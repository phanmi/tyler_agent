package org.tyler.filter;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Tests the access-token cookie: its attributes when given and when dropped, and when a request carries it. */
class AccessTokenCookieTest {

    private static final String TOKEN = "0123456789abcdef".repeat(4);
    private static final String SAME_SITE = "SameSite";

    private final AccessTokenCookie cookie = new AccessTokenCookie(new ApiAccessToken(TOKEN));
    private final MockHttpServletResponse response = new MockHttpServletResponse();

    @Test
    void theIssuedCookieHoldsTheTokenWhereNoScriptAndNoOtherSiteCanUseIt() {
        cookie.issue(response);

        Cookie issued = response.getCookie(AccessTokenCookie.NAME);
        assertEquals(TOKEN, issued.getValue());
        assertTrue(issued.isHttpOnly());
        assertTrue(issued.getSecure());
        assertEquals("Strict", issued.getAttribute(SAME_SITE));
        assertEquals(Duration.ofDays(90).toSeconds(), issued.getMaxAge());
    }

    @Test
    void theCookieMeetsWhatABrowserRequiresOfItsHostPrefix() {
        cookie.issue(response);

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
    void aRequestCarriesTheCookieOnlyWithTheTokenInIt() {
        assertTrue(cookie.isCarriedBy(requestWith(new Cookie(AccessTokenCookie.NAME, TOKEN))));
        assertFalse(cookie.isCarriedBy(requestWith(new Cookie(AccessTokenCookie.NAME, "f".repeat(64)))));
        assertFalse(cookie.isCarriedBy(requestWith(new Cookie(AccessTokenCookie.NAME, ""))));
        assertFalse(cookie.isCarriedBy(requestWith(new Cookie("another-cookie", TOKEN))));
        assertFalse(cookie.isCarriedBy(new MockHttpServletRequest()));
    }

    private static MockHttpServletRequest requestWith(Cookie sent) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(sent);
        return request;
    }

    @Test
    void aResponseNeverCarriesTwoValuesForTheCookie() {
        cookie.issue(response);
        cookie.expire(response);

        assertEquals(1, response.getHeaders(HttpHeaders.SET_COOKIE).size());
        assertFalse(response.getHeader(HttpHeaders.SET_COOKIE).contains(TOKEN));

        cookie.issue(response);

        assertEquals(1, response.getHeaders(HttpHeaders.SET_COOKIE).size());
        assertEquals(TOKEN, response.getCookie(AccessTokenCookie.NAME).getValue());
    }
}
