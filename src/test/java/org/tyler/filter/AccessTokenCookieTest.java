package org.tyler.filter;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.tyler.model.session.SignInId;

import java.time.Duration;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests the access-token cookie: its value and attributes when given, renewed and dropped, and
 * which sign-in a request's cookie belongs to.
 */
class AccessTokenCookieTest {

    private static final String TOKEN = "0123456789abcdef".repeat(4);
    private static final String ANOTHER_TOKEN = "f".repeat(64);
    private static final SignInId SIGN_IN = new SignInId("0123456789abcdef0123456789abcdef");
    private static final String VALUE = TOKEN + "." + SIGN_IN.value();
    private static final String SAME_SITE = "SameSite";

    private final AccessTokenCookie cookie = new AccessTokenCookie(new ApiAccessToken(TOKEN));
    private final MockHttpServletResponse response = new MockHttpServletResponse();

    @Test
    void theIssuedCookieHoldsTheTokenAndTheSignInWhereNoScriptAndNoOtherSiteCanUseIt() {
        cookie.issue(response, SIGN_IN);

        Cookie issued = response.getCookie(AccessTokenCookie.NAME);
        assertEquals(VALUE, issued.getValue());
        assertTrue(issued.isHttpOnly());
        assertTrue(issued.getSecure());
        assertEquals("Strict", issued.getAttribute(SAME_SITE));
        assertEquals(Duration.ofDays(90).toSeconds(), issued.getMaxAge());
    }

    @Test
    void theCookieMeetsWhatABrowserRequiresOfItsHostPrefix() {
        cookie.issue(response, SIGN_IN);

        Cookie issued = response.getCookie(AccessTokenCookie.NAME);
        assertTrue(issued.getName().startsWith("__Host-"));
        assertTrue(issued.getSecure());
        assertEquals("/", issued.getPath());
        assertNull(issued.getDomain());
    }

    @Test
    void droppingTheCookieKeepsTheAttributesABrowserNeedsToAcceptTheChange() {
        cookie.expire(response);

        Cookie dropped = response.getCookie(AccessTokenCookie.NAME);
        assertEquals("", dropped.getValue());
        assertEquals(0, dropped.getMaxAge());
        assertTrue(dropped.isHttpOnly());
        assertTrue(dropped.getSecure());
        assertEquals("/", dropped.getPath());
        assertEquals("Strict", dropped.getAttribute(SAME_SITE));
    }

    @Test
    void aRequestsCookieWithTheTokenInItSaysWhichSignInItBelongsTo() {
        assertEquals(Optional.of(SIGN_IN), cookie.signInOf(requestWith(new Cookie(AccessTokenCookie.NAME, VALUE))));
    }

    /**
     * The token alone is what a browser holds that signed in before sign-ins had IDs. It is no
     * longer the cookie, so that browser signs in once more.
     */
    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.0123456789abcdef",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.0123456789ABCDEF0123456789ABCDEF",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.0123456789abcdef0123456789abcdef.x",
            "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff.0123456789abcdef0123456789abcdef",
            ".0123456789abcdef0123456789abcdef", "0123456789abcdef0123456789abcdef"})
    void aCookieOfAnotherFormOrWithAnotherTokenIsNotTheCookie(String value) {
        assertEquals(Optional.empty(), cookie.signInOf(requestWith(new Cookie(AccessTokenCookie.NAME, value))));
    }

    @Test
    void aRequestWithoutTheCookieBelongsToNoSignIn() {
        assertEquals(Optional.empty(), cookie.signInOf(requestWith(new Cookie("another-cookie", VALUE))));
        assertEquals(Optional.empty(), cookie.signInOf(new MockHttpServletRequest()));
    }

    @Test
    void renewingGivesTheCookieOfTheSameSignInForItsFullLifetimeAgain() {
        cookie.renew(requestWith(new Cookie(AccessTokenCookie.NAME, VALUE)), response);

        Cookie renewed = response.getCookie(AccessTokenCookie.NAME);
        assertEquals(VALUE, renewed.getValue());
        assertEquals(Duration.ofDays(90).toSeconds(), renewed.getMaxAge());
    }

    @Test
    void renewingSetsNoCookieForARequestWithoutTheCookie() {
        cookie.renew(requestWith(new Cookie(AccessTokenCookie.NAME, ANOTHER_TOKEN + "." + SIGN_IN.value())), response);
        cookie.renew(new MockHttpServletRequest(), response);

        assertNull(response.getHeader(HttpHeaders.SET_COOKIE));
    }

    private static MockHttpServletRequest requestWith(Cookie sent) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(sent);
        return request;
    }

    @Test
    void aResponseNeverCarriesTwoValuesForTheCookie() {
        cookie.issue(response, SIGN_IN);
        cookie.expire(response);

        assertEquals(1, response.getHeaders(HttpHeaders.SET_COOKIE).size());
        assertFalse(response.getHeader(HttpHeaders.SET_COOKIE).contains(TOKEN));

        cookie.issue(response, SIGN_IN);

        assertEquals(1, response.getHeaders(HttpHeaders.SET_COOKIE).size());
        assertEquals(VALUE, response.getCookie(AccessTokenCookie.NAME).getValue());
    }
}
