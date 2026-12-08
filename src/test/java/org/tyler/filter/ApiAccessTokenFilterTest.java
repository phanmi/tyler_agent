package org.tyler.filter;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.core.NestedRuntimeException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.tyler.TylerAgentApplication;
import org.tyler.config.CorsConfig;
import org.tyler.config.TestLlmModels;
import org.tyler.controller.llm.LlmController;
import org.tyler.exceptionHandler.GenericExceptionHandler;
import org.tyler.model.session.SignInId;
import org.tyler.service.llm.ILlmKeyService;
import org.tyler.service.llm.ILlmSettingsService;
import org.tyler.service.session.ISignInService;

import java.net.InetAddress;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Tests that every request requires the token, in the header or in the cookie, and what stays reachable without it. */
@ExtendWith(OutputCaptureExtension.class)
class ApiAccessTokenFilterTest {

    private static final String TOKEN = "0123456789abcdef".repeat(4);
    private static final SignInId SIGN_IN = new SignInId("0123456789abcdef0123456789abcdef");
    private static final SignInId SIGNED_OUT = new SignInId("fedcba9876543210fedcba9876543210");
    /** What the cookie of a signed-in browser holds: the token and the browser's sign-in. */
    private static final String COOKIE = TOKEN + "." + SIGN_IN.value();
    private static final String SIGNED_OUT_COOKIE = TOKEN + "." + SIGNED_OUT.value();
    private static final InetAddress LOOPBACK = InetAddress.getLoopbackAddress();
    private static final String FETCH_SITE = "Sec-Fetch-Site";
    private static final int NINETY_DAYS_IN_SECONDS = 90 * 24 * 60 * 60;

    private final ILlmSettingsService settings = mock(ILlmSettingsService.class);
    private final ILlmKeyService keys = mock(ILlmKeyService.class);

    private MockMvc mvc(String token) {
        when(settings.get()).thenReturn(TestLlmModels.CATALOG.defaultSettings());
        return MockMvcBuilders.standaloneSetup(new LlmController(settings, keys, TestLlmModels.CATALOG))
                .setControllerAdvice(new GenericExceptionHandler())
                .addFilters(filter(token, LOOPBACK))
                .build();
    }

    /** A filter for which one sign-in, {@link #SIGNED_OUT}, signed out. */
    private static ApiAccessTokenFilter filter(String token, InetAddress bindAddress) {
        ApiAccessToken accessToken = new ApiAccessToken(token);
        ISignInService signIns = mock(ISignInService.class);
        when(signIns.isSignedOut(SIGNED_OUT)).thenReturn(true);
        return new ApiAccessTokenFilter(accessToken, new AccessTokenCookie(accessToken), signIns, bindAddress);
    }

    private static Cookie cookieHolding(String value) {
        return new Cookie(AccessTokenCookie.NAME, value);
    }

    @Test
    void theCookieIsAcceptedFromTheServersOwnPageAndRenewed(CapturedOutput output) throws Exception {
        mvc(TOKEN).perform(get("/api/llm/settings").cookie(cookieHolding(COOKIE)).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isOk())
                // The renewal keeps the sign-in, so signing this browser out later still ends this cookie.
                .andExpect(cookie().value(AccessTokenCookie.NAME, COOKIE))
                .andExpect(cookie().maxAge(AccessTokenCookie.NAME, NINETY_DAYS_IN_SECONDS));
        assertFalse(output.getAll().contains(TOKEN));
    }

    @Test
    void aCookieRequestThatAnotherWebsiteStartedIsRejected(CapturedOutput output) throws Exception {
        mvc(TOKEN).perform(put("/api/llm/keys/openai").cookie(cookieHolding(COOKIE))
                        .header(HttpHeaders.HOST, "tyler.example")
                        .header(HttpHeaders.ORIGIN, "https://evil.example")
                        .header(FETCH_SITE, "cross-site")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"apiKey\":\"SYNTHETIC_KEY\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "TylerToken"))
                .andExpect(content().json("{\"error\":\"Unauthorized\"}"))
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
        verifyNoInteractions(keys);
        assertTrue(output.getAll().contains("this server's own page did not start: PUT /api/llm/keys/openai"));
        assertFalse(output.getAll().contains(TOKEN));
    }

    /**
     * A late answer to a request from before the sign-out gives the browser this cookie back. The
     * refusal expires nothing: it could arrive after the user's next sign-in and remove the new cookie.
     */
    @Test
    void aCookieWhoseSignInSignedOutIsRejectedAndSetsNoCookie(CapturedOutput output) throws Exception {
        mvc(TOKEN).perform(put("/api/llm/keys/openai").cookie(cookieHolding(SIGNED_OUT_COOKIE))
                        .header(FETCH_SITE, "same-origin")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"apiKey\":\"SYNTHETIC_KEY\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "TylerToken"))
                .andExpect(content().json("{\"error\":\"Unauthorized\"}"))
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
        verifyNoInteractions(keys);
        assertTrue(output.getAll().contains("of a browser that signed out: PUT /api/llm/keys/openai"));
        assertFalse(output.getAll().contains(TOKEN));
    }

    /** How a user signs in again while the browser still holds the cookie that a late answer gave it. */
    @Test
    void theTokenHeaderLetsARequestInThoughItsCookieSignedOut() throws Exception {
        mvc(TOKEN).perform(get("/api/llm/settings").header(ApiAccessTokenFilter.HEADER, TOKEN)
                        .cookie(cookieHolding(SIGNED_OUT_COOKIE)).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isOk());
    }

    /** The token alone is the cookie of a browser that signed in before sign-ins had IDs. */
    @ParameterizedTest
    @ValueSource(strings = {"", "wrong", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.not-a-sign-in",
            "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff.0123456789abcdef0123456789abcdef"})
    void aCookieOfAnotherFormOrWithoutTheTokenIsRejectedAndNotRenewed(String value) throws Exception {
        mvc(TOKEN).perform(get("/api/llm/settings").cookie(cookieHolding(value)).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }

    @Test
    void theTokenHeaderDecidesWhenItIsSentSoACookieCannotLetAWrongTokenIn() throws Exception {
        mvc(TOKEN).perform(get("/api/llm/settings").header(ApiAccessTokenFilter.HEADER, "f".repeat(64))
                        .cookie(cookieHolding(COOKIE)).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void aRequestWithTheTokenHeaderIsNotHeldToTheCookieRules() throws Exception {
        // The desktop window's page is a file, so the browser calls its requests cross-site.
        mvc(TOKEN).perform(get("/api/llm/settings").header(ApiAccessTokenFilter.HEADER, TOKEN)
                        .header(HttpHeaders.ORIGIN, CorsConfig.DESKTOP_ORIGIN).header(FETCH_SITE, "cross-site"))
                .andExpect(status().isOk())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }

    @Test
    void theMatchingTokenIsAccepted() throws Exception {
        mvc(TOKEN).perform(get("/api/llm/settings").header(ApiAccessTokenFilter.HEADER, TOKEN))
                .andExpect(status().isOk());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "wrong", "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcde",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0"})
    void aWrongTokenIsRejectedBeforeAnyControllerWork(String supplied, CapturedOutput output) throws Exception {
        mvc(TOKEN).perform(put("/api/llm/keys/openai").header(ApiAccessTokenFilter.HEADER, supplied)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"apiKey\":\"SYNTHETIC_KEY\"}"))
                .andExpect(status().isUnauthorized())
                // Marks the refusal as this filter's, so a page can tell it from a controller's 401.
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "TylerToken"))
                .andExpect(content().json("{\"error\":\"Unauthorized\"}"));
        verifyNoInteractions(keys);
        assertFalse(output.getAll().contains(TOKEN));
    }

    @Test
    void aMissingTokenIsRejected() throws Exception {
        mvc(TOKEN).perform(get("/api/llm/settings")).andExpect(status().isUnauthorized());
        mvc(TOKEN).perform(get("/api")).andExpect(status().isUnauthorized());
        verifyNoInteractions(keys);
    }

    @Test
    void corsPreflightsPassToCorsHandlingWithoutTheToken() throws Exception {
        MockHttpServletRequest preflight = new MockHttpServletRequest("OPTIONS", "/api/llm/settings");
        preflight.addHeader("Origin", "null");
        preflight.addHeader("Access-Control-Request-Method", "PUT");
        MockFilterChain chain = new MockFilterChain();

        filter(TOKEN, LOOPBACK).doFilter(preflight, new MockHttpServletResponse(), chain);

        assertSame(preflight, chain.getRequest());
        // An OPTIONS request that is not a preflight still needs the token.
        mvc(TOKEN).perform(options("/api/llm/settings")).andExpect(status().isUnauthorized());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/apix", "/api;x/llm/settings", "/%61pi/llm/settings", "/API/llm/settings", "/"})
    void everyPathNeedsTheTokenSoRoutingAliasesCannotSkipTheCheck(String path) throws Exception {
        mvc(TOKEN).perform(get(path)).andExpect(status().isUnauthorized());
    }

    @Test
    void theDesktopWindowCanReadARejection() throws Exception {
        mvc(TOKEN).perform(get("/api/llm/settings").header(HttpHeaders.ORIGIN, CorsConfig.DESKTOP_ORIGIN))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, CorsConfig.DESKTOP_ORIGIN));
        mvc(TOKEN).perform(get("/api/llm/settings").header(HttpHeaders.ORIGIN, "http://evil.example"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    @Test
    void withoutATokenStartupFailsWhenBoundToEveryInterface() {
        assertThrows(IllegalStateException.class, () -> filter("", null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"0.0.0.0", "::", "10.0.0.5"})
    void withoutATokenStartupFailsOnAnAddressTheNetworkCanReach(String address) throws Exception {
        InetAddress bindAddress = InetAddress.getByName(address);
        var error = assertThrows(IllegalStateException.class, () -> filter(null, bindAddress));
        assertTrue(error.getMessage().contains("TYLER_ACCESS_TOKEN"));
    }

    @Test
    void aConfiguredTokenAllowsAnAddressTheNetworkCanReach() {
        assertDoesNotThrow(() -> filter(TOKEN, InetAddress.getByName("0.0.0.0")));
    }

    @Test
    void realStartupRefusesANetworkBindWithoutAToken(@TempDir Path workspace) {
        var error = assertThrows(NestedRuntimeException.class, () -> SpringApplication.run(TylerAgentApplication.class,
                "--server.address=0.0.0.0", "--server.port=0", "--agent.access-token=",
                "--agent.workspace-dir=" + workspace, "--spring.main.banner-mode=off"));
        assertInstanceOf(IllegalStateException.class, error.getRootCause());
        assertTrue(error.getRootCause().getMessage().contains("TYLER_ACCESS_TOKEN"));
    }

    @Test
    void withoutAConfiguredTokenTheApiStaysOpen(CapturedOutput output) throws Exception {
        mvc("").perform(get("/api/llm/settings")).andExpect(status().isOk());
        mvc(null).perform(get("/api/llm/settings")).andExpect(status().isOk());
        assertFalse(output.getAll().isEmpty());
    }
}
