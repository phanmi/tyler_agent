package org.tyler.controller.session;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.tyler.exceptionHandler.GenericExceptionHandler;
import org.tyler.filter.AccessTokenCookie;
import org.tyler.filter.ApiAccessToken;
import org.tyler.filter.ApiAccessTokenFilter;

import java.net.InetAddress;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Tests signing a browser in and out over HTTP, behind the real access-token filter. */
@ExtendWith(OutputCaptureExtension.class)
class SessionControllerTest {

    private static final String TOKEN = "0123456789abcdef".repeat(4);
    private static final String ANOTHER_TOKEN = "f".repeat(64);
    private static final String SESSION = "/api/session";

    private static MockMvc mvc(String configuredToken) {
        ApiAccessToken token = new ApiAccessToken(configuredToken);
        return MockMvcBuilders.standaloneSetup(new SessionController(new AccessTokenCookie(token)))
                .setControllerAdvice(new GenericExceptionHandler())
                .addFilters(new ApiAccessTokenFilter(token, new AccessTokenCookie(token), InetAddress.getLoopbackAddress()))
                .build();
    }

    @Test
    void signingOutWithTheCookieLeavesOnlyTheExpiredCookieOnTheResponse() throws Exception {
        MvcResult result = mvc(TOKEN).perform(delete(SESSION).cookie(new Cookie(AccessTokenCookie.NAME, TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent())
                .andExpect(cookie().maxAge(AccessTokenCookie.NAME, 0))
                .andReturn();
        // The filter renews the cookie on the way in. That renewal must not reach the browser.
        assertEquals(1, result.getResponse().getHeaders(HttpHeaders.SET_COOKIE).size());
    }

    @Test
    void theRightTokenSignsTheBrowserInWithACookieThatHoldsIt(CapturedOutput output) throws Exception {
        mvc(TOKEN).perform(post(SESSION).header(ApiAccessTokenFilter.HEADER, TOKEN))
                .andExpect(status().isNoContent())
                .andExpect(cookie().value(AccessTokenCookie.NAME, TOKEN));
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
    void signingOutExpiresTheCookie(CapturedOutput output) throws Exception {
        mvc(TOKEN).perform(delete(SESSION).header(ApiAccessTokenFilter.HEADER, TOKEN))
                .andExpect(status().isNoContent())
                .andExpect(cookie().maxAge(AccessTokenCookie.NAME, 0));
        assertFalse(output.getAll().contains(TOKEN));
    }

    @Test
    void withNoTokenConfiguredSigningInSetsNoCookieFromWhatTheCallerSent() throws Exception {
        mvc("").perform(post(SESSION).header(ApiAccessTokenFilter.HEADER, ANOTHER_TOKEN))
                .andExpect(status().isNoContent())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }
}
