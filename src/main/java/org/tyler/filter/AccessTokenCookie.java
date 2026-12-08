package org.tyler.filter;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.tyler.model.session.SignInId;

import java.time.Duration;
import java.util.Arrays;
import java.util.Optional;

/**
 * The cookie that holds the access token for a page served from the API's own origin.
 *
 * <p>A page in a phone's browser has nowhere to keep the token that its own scripts cannot
 * read, so the backend keeps it for the page in this cookie. {@code HttpOnly} hides it from
 * scripts, {@code Secure} keeps it off plain HTTP, and {@code SameSite=Strict} stops the browser
 * from sending it with a request that another website started.
 *
 * <p>The cookie's value is the token, {@value #SEPARATOR}, and the ID of the browser's sign-in.
 * The token is the proof, so replacing the token on the server signs every browser out. The ID
 * says which sign-in the cookie belongs to, so that the server can refuse the cookie of one
 * browser that signed out. A value of any other form is not the cookie: that includes a value
 * with the token alone, which is what a browser holds that signed in before sign-ins had IDs.
 *
 * <p>This is the only cookie the backend sets. {@link #issue}, {@link #renew} and {@link #expire}
 * each replace the response's {@code Set-Cookie} header, so a response never carries two values
 * for the cookie: signing out replaces the renewal that {@link ApiAccessTokenFilter} put there on
 * the way in.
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

    /** Stands between the token and the sign-in's ID. Both are hexadecimal, so neither holds it. */
    static final String SEPARATOR = ".";

    private static final String WHOLE_SITE = "/";
    private static final String SAME_SITE = "Strict";

    private final ApiAccessToken token;

    public AccessTokenCookie(ApiAccessToken token) {
        this.token = token;
    }

    /**
     * Returns the sign-in of the cookie that the request carries. Empty when the request carries
     * no cookie with the configured token and a sign-in's ID in it.
     */
    public Optional<SignInId> signInOf(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        return Arrays.stream(cookies)
                .filter(sent -> NAME.equals(sent.getName()))
                .flatMap(sent -> signInIn(sent.getValue()).stream())
                .findFirst();
    }

    /** Reads a cookie value: the sign-in's ID, when the configured token stands before it. */
    private Optional<SignInId> signInIn(String value) {
        // A container may give no value for a cookie that was sent as a bare name.
        int separator = value == null ? -1 : value.indexOf(SEPARATOR);
        if (separator < 0 || !token.matches(value.substring(0, separator))) {
            return Optional.empty();
        }
        return SignInId.parse(value.substring(separator + SEPARATOR.length()));
    }

    /**
     * Gives the browser the cookie of this sign-in for {@link #LIFETIME} from now. Does nothing
     * when no token is configured: the API is open then, and there is nothing to hold.
     */
    public void issue(HttpServletResponse response, SignInId signIn) {
        if (!token.isConfigured()) {
            return;
        }
        response.setHeader(HttpHeaders.SET_COOKIE, cookie(token.value() + SEPARATOR + signIn.value(), LIFETIME));
    }

    /**
     * Gives the browser the cookie that the request carried again, for {@link #LIFETIME} from
     * now and with the same sign-in in it. Every request that the cookie let in calls this, which
     * is how a browser in use stays signed in. Does nothing for a request without the cookie.
     */
    public void renew(HttpServletRequest request, HttpServletResponse response) {
        signInOf(request).ifPresent(signIn -> issue(response, signIn));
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
