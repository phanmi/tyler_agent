package org.tyler.controller.session;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.tyler.config.SessionDatabaseConfig;
import org.tyler.dao.session.ISignOutDAO;
import org.tyler.dao.session.SignOutDAOSqlite;
import org.tyler.exceptionHandler.GenericExceptionHandler;
import org.tyler.exceptionHandler.SqlExceptionHandler;
import org.tyler.filesandbox.FileSandbox;
import org.tyler.filter.AccessTokenCookie;
import org.tyler.filter.ApiAccessToken;
import org.tyler.filter.ApiAccessTokenFilter;
import org.tyler.model.session.SignInId;
import org.tyler.service.session.ISignInService;
import org.tyler.service.session.SignInService;

import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Tests signing a browser in and out over HTTP, behind the real access-token filter, with the
 * real sign-in service over a real SQLite table.
 */
@ExtendWith(OutputCaptureExtension.class)
class SessionControllerTest {

    private static final String TOKEN = "0123456789abcdef".repeat(4);
    private static final String ANOTHER_TOKEN = "f".repeat(64);
    private static final String SESSION = "/api/session";
    private static final String FETCH_SITE = "Sec-Fetch-Site";
    private static final String DATABASE = "sign-out.sqlite";
    private static final int NINETY_DAYS_IN_SECONDS = 90 * 24 * 60 * 60;

    @TempDir Path workspace;

    private ISignOutDAO signOuts() throws Exception {
        var config = new SessionDatabaseConfig();
        return new SignOutDAOSqlite(config.sessionJdbcTemplate(
                config.sessionDataSource(new FileSandbox(workspace.toString()), DATABASE)));
    }

    /** One backend. The sign-outs it knows are its own, so a test that follows a browser keeps one. */
    private MockMvc mvc(String configuredToken) throws Exception {
        ApiAccessToken token = new ApiAccessToken(configuredToken);
        AccessTokenCookie accessCookie = new AccessTokenCookie(token);
        ISignInService signIns = new SignInService(signOuts(), DATABASE);
        return MockMvcBuilders.standaloneSetup(new SessionController(accessCookie, signIns))
                .setControllerAdvice(new SqlExceptionHandler(), new GenericExceptionHandler())
                .addFilters(new ApiAccessTokenFilter(token, accessCookie, signIns, InetAddress.getLoopbackAddress()))
                .build();
    }

    /** Signs a browser in, and returns the cookie that it then sends with its requests. */
    private static Cookie signIn(MockMvc backend) throws Exception {
        String value = backend.perform(post(SESSION).header(ApiAccessTokenFilter.HEADER, TOKEN))
                .andExpect(status().isNoContent())
                .andReturn().getResponse().getCookie(AccessTokenCookie.NAME).getValue();
        return new Cookie(AccessTokenCookie.NAME, value);
    }

    private static SignInId signInOf(Cookie sent) {
        return new SignInId(sent.getValue().substring(TOKEN.length() + 1));
    }

    @Test
    void signingInGivesACookieWithTheTokenAndASignInOfItsOwn(CapturedOutput output) throws Exception {
        MockMvc backend = mvc(TOKEN);

        Cookie first = signIn(backend);
        Cookie second = signIn(backend);

        assertTrue(first.getValue().matches(TOKEN + "\\.[0-9a-f]{32}"));
        assertTrue(second.getValue().matches(TOKEN + "\\.[0-9a-f]{32}"));
        assertNotEquals(first.getValue(), second.getValue());
        assertFalse(output.getAll().contains(TOKEN));
    }

    @Test
    void aWrongOrMissingTokenIsRefusedAndSetsNoCookie() throws Exception {
        mvc(TOKEN).perform(post(SESSION).header(ApiAccessTokenFilter.HEADER, ANOTHER_TOKEN))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
        mvc(TOKEN).perform(post(SESSION))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }

    @Test
    void theTokenIsNotAcceptedInTheUrlOrTheBody() throws Exception {
        mvc(TOKEN).perform(post(SESSION).queryParam("token", TOKEN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"token\":\"" + TOKEN + "\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }

    @Test
    void signingOutRecordsTheSignInAndLeavesOnlyTheExpiredCookieOnTheResponse() throws Exception {
        MockMvc backend = mvc(TOKEN);
        Cookie browser = signIn(backend);

        MvcResult result = backend.perform(delete(SESSION).cookie(browser).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isNoContent())
                .andExpect(cookie().maxAge(AccessTokenCookie.NAME, 0))
                .andReturn();

        // The filter renews the cookie on the way in. That renewal must not reach the browser.
        assertEquals(1, result.getResponse().getHeaders(HttpHeaders.SET_COOKIE).size());
        assertEquals(Set.of(signInOf(browser)), signOuts().loadAll());
    }

    @Test
    void afterSigningOutTheServerRefusesThatCookieAndStillAcceptsAnotherSignIn() throws Exception {
        MockMvc backend = mvc(TOKEN);
        Cookie signedOut = signIn(backend);
        Cookie other = signIn(backend);
        backend.perform(delete(SESSION).cookie(signedOut).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isNoContent());

        backend.perform(post(SESSION).cookie(signedOut).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
        backend.perform(post(SESSION).cookie(other).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isNoContent());
    }

    @Test
    void signingOutWithTheTokenHeaderAndNoCookieRecordsNothing(CapturedOutput output) throws Exception {
        mvc(TOKEN).perform(delete(SESSION).header(ApiAccessTokenFilter.HEADER, TOKEN))
                .andExpect(status().isNoContent())
                .andExpect(cookie().maxAge(AccessTokenCookie.NAME, 0));

        assertTrue(signOuts().loadAll().isEmpty());
        assertFalse(output.getAll().contains(TOKEN));
    }

    /** The page then says that the browser is still signed in, and it is: with the cookie as renewed. */
    @Test
    void aSignOutThatCannotBeRecordedFailsAndLeavesTheBrowserSignedIn() throws Exception {
        MockMvc backend = mvc(TOKEN);
        Cookie browser = signIn(backend);
        Files.delete(workspace.resolve(DATABASE));
        Files.createDirectory(workspace.resolve(DATABASE));

        backend.perform(delete(SESSION).cookie(browser).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isInternalServerError())
                .andExpect(content().json("{\"error\":\"Database operation failed. Please try again later\"}"))
                .andExpect(cookie().value(AccessTokenCookie.NAME, browser.getValue()))
                .andExpect(cookie().maxAge(AccessTokenCookie.NAME, NINETY_DAYS_IN_SECONDS));

        backend.perform(post(SESSION).cookie(browser).header(FETCH_SITE, "same-origin"))
                .andExpect(status().isNoContent());
    }

    @Test
    void withNoTokenConfiguredSigningInSetsNoCookieFromWhatTheCallerSent() throws Exception {
        mvc("").perform(post(SESSION).header(ApiAccessTokenFilter.HEADER, ANOTHER_TOKEN))
                .andExpect(status().isNoContent())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }
}
