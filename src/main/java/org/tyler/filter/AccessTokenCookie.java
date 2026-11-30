package org.tyler.filter;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Arrays;

/**
 * The cookie that holds the access token for a page served from the API's own origin.
 *
 * <p>A page in a phone's browser has nowhere to keep the token that its own scripts cannot
 * read, so the backend keeps it for the page in this cookie. {@code HttpOnly} hides it from
 * scripts, {@code Secure} keeps it off plain HTTP, and {@code SameSite=Strict} stops the browser
 * from sending it with a request that another website started. The cookie holds the token
 * itself, so replacing the token on the server signs every browser out.
 *
 * <p>This is the only cookie the backend sets. {@link #issue} and {@link #expire} each replace the
 * response's {@code Set-Cookie} header, so a response never carries two values for the cookie:
 * signing out replaces the renewal that {@link ApiAccessTokenFilter} put there on the way in.
 */
@Component
public class AccessTokenCookie {

    /**
     * A browser accepts a {@code __Host-} cookie only over HTTPS, for the whole site, and from
     * the host itself, so a page on another host of the same domain cannot plant or replace it.
     */
    public static final String NAME = "__Host-tyler-token";

    /** A browser that was given the cookie within this time is not asked for the token again. */
    public static final Duration LIFETIME = Duration.ofDays(90);

    private static final String WHOLE_SITE = "/";
    private static final String SAME_SITE = "Strict";

    private final ApiAccessToken token;

    public AccessTokenCookie(ApiAccessToken token) {
        this.token = token;
    }

    /** Returns whether the request carries the cookie with the configured token in it. */
    public boolean isCarriedBy(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return false;
        }
        return Arrays.stream(cookies)
                .anyMatch(sent -> NAME.equals(sent.getName()) && token.matches(sent.getValue()));
    }

    /**
     * Gives the browser the cookie for {@link #LIFETIME} from now. Signing in calls this, and so
     * does every request the cookie carried, which is how a browser in use stays signed in. Does
     * nothing when no token is configured: the API is open then, and there is nothing to hold.
     */
    public void issue(HttpServletResponse response) {
        if (!token.isConfigured()) {
            return;
        }
        response.setHeader(HttpHeaders.SET_COOKIE, cookie(token.value(), LIFETIME));
    }

    /** Tells the browser to drop the cookie. */
    public void expire(HttpServletResponse response) {
        response.setHeader(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO));
    }

    /** Dropping the cookie needs the same attributes: a browser refuses a __Host- cookie without them. */
    private static String cookie(String value, Duration maxAge) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(true)
                .sameSite(SAME_SITE)
                .path(WHOLE_SITE)
                .maxAge(maxAge)
                .build()
                .toString();
    }
}
