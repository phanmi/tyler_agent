package org.tyler.filter;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;

/**
 * Decides whether a request that carries the cookie was started by a page of this server's own
 * origin.
 *
 * <p>A browser attaches a cookie on its own, so a page on another website could make the browser
 * call the API with the user's cookie. {@code SameSite=Strict} already tells the browser not to
 * do that; this check is the server's own refusal, for a browser that sends the cookie anyway.
 * It is not applied to a request with the token header, which no other website can send.
 */
final class SameOriginCheck {

    /** Set by the browser itself, never by page script, so a page cannot fake it. */
    static final String FETCH_SITE_HEADER = "Sec-Fetch-Site";

    private static final String SAME_ORIGIN = "same-origin";

    /** The cookie is {@code Secure}, so the page that holds it was loaded over HTTPS. */
    private static final String PAGE_SCHEME = "https://";

    private SameOriginCheck() {
    }

    static boolean passes(HttpServletRequest request) {
        String fetchSite = request.getHeader(FETCH_SITE_HEADER);
        if (fetchSite != null) {
            return SAME_ORIGIN.equals(fetchSite);
        }
        // A browser too old for Sec-Fetch-Site still names the page's origin on every request
        // that can change data and on every cross-origin script request.
        String origin = request.getHeader(HttpHeaders.ORIGIN);
        if (origin != null) {
            return isOwnOrigin(origin, request.getHeader(HttpHeaders.HOST));
        }
        // Neither header: such a browser's plain read, whose answer another website cannot see,
        // or a caller that is not a browser and has the cookie only because it has the token.
        return true;
    }

    /** The proxy passes the browser's {@code Host} on unchanged, so it names this server as the page saw it. */
    private static boolean isOwnOrigin(String origin, String host) {
        return host != null && origin.equalsIgnoreCase(PAGE_SCHEME + host);
    }
}
