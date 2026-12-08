package org.tyler.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.tyler.config.CorsConfig;
import org.tyler.model.session.SignInId;
import org.tyler.service.session.ISignInService;

import java.io.IOException;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

/**
 * Requires the access token on every request except CORS preflights.
 *
 * <p>Loopback binding and CORS do not stop other local programs, or web pages that send
 * {@code Origin: null} (sandboxed frames) or rebind DNS to 127.0.0.1, from calling the API.
 * The desktop launcher generates a random token for each backend process, passes it in
 * {@code TYLER_ACCESS_TOKEN}, and gives it only to its own window, which sends it in
 * {@value #HEADER}. A container deployment supplies a long-lived token through the same variable.
 * A request without the matching token gets HTTP 401 before any controller runs.
 *
 * <p>A page served from the API's own origin cannot keep the token out of reach of its scripts,
 * so it sends the token once to sign in and afterwards carries it in {@link AccessTokenCookie}.
 * The cookie is accepted only on a request without the header, and only when
 * {@link SameOriginCheck} finds that this server's own page started it, because a browser would
 * attach the cookie to another website's request too. Each accepted cookie request renews the
 * cookie.
 *
 * <p>The cookie also names the browser's sign-in, and a cookie whose sign-in signed out is
 * refused ({@link ISignInService}). Signing out cannot take the cookie away for good: the renewal
 * is put on an answer before the request is worked on, so an answer that arrives after the
 * sign-out gives the browser the cookie back. That cookie names the sign-in that signed out, and
 * is refused here. The refusal sets no cookie: an answer that expired the cookie could arrive
 * after the user's next sign-in, and would remove the new cookie.
 *
 * <p>CORS preflights carry no custom headers, so they pass through to Spring's CORS handling;
 * the actual request that follows still needs the token. When no token is configured (a
 * backend started by hand for development), the API stays open with a warning on a loopback
 * address. On any other address startup fails, because the network could reach an open API.
 * {@link ApiAccessToken} holds the token and compares it. The token is never logged.
 *
 * <p>Every path is checked, not only {@code /api}: the container routes {@code /api;x/...} and
 * percent-encoded paths to the same controllers, so a prefix test on the raw URI could be
 * bypassed. Nothing outside the API is served. A rejection repeats the CORS header Spring would
 * add for the desktop window's {@code file://} origin, so the window reads the 401 instead of a
 * network error.
 */
@Component
// Reject before request-ID setup, body binding, or any controller work.
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ApiAccessTokenFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Tyler-Token";

    /**
     * Sent in {@code WWW-Authenticate} with this filter's 401, and with no other. A controller
     * answers 401 too when a model provider rejects its API key, so a page needs this to tell
     * "sign in again" from "this request failed". Browsers ignore a scheme they do not know.
     */
    public static final String CHALLENGE = "TylerToken";

    private static final Logger log = LoggerFactory.getLogger(ApiAccessTokenFilter.class);

    private static final String NO_TOKEN_LOG = "Rejected an API request without a valid access token: {} {}";
    private static final String COOKIE_FROM_ELSEWHERE_LOG =
            "Rejected a request with the access-token cookie that this server's own page did not start: {} {}";
    private static final String SIGNED_OUT_LOG =
            "Rejected a request with the access-token cookie of a browser that signed out: {} {}";

    /** Who a request is from, as far as the token shows. */
    private enum Caller {
        /** It sent the token in the header. */
        WITH_TOKEN_HEADER,
        /** It carries the cookie of a sign-in that did not sign out, and this server's own page started it. */
        OWN_PAGE_WITH_COOKIE,
        /** It carries the cookie, but something other than this server's own page started it. */
        COOKIE_FROM_ELSEWHERE,
        /** It carries the cookie of a sign-in that signed out. */
        SIGNED_OUT,
        /** It proved nothing. */
        UNKNOWN
    }

    private final ApiAccessToken token;
    private final AccessTokenCookie cookie;
    private final ISignInService signIns;

    public ApiAccessTokenFilter(ApiAccessToken token, AccessTokenCookie cookie, ISignInService signIns,
                                @Value("${server.address:#{null}}") InetAddress bindAddress) {
        this.token = token;
        this.cookie = cookie;
        this.signIns = signIns;
        if (!token.isConfigured()) {
            requireLoopback(bindAddress);
            log.warn("No API access token is configured; the API accepts requests from any local caller");
        }
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !token.isConfigured() || isPreflight(request);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        switch (identify(request)) {
            case WITH_TOKEN_HEADER -> chain.doFilter(request, response);
            case OWN_PAGE_WITH_COOKIE -> {
                // Every use renews the cookie, so only a browser left unused for its whole lifetime is signed out.
                cookie.renew(request, response);
                chain.doFilter(request, response);
            }
            case COOKIE_FROM_ELSEWHERE -> reject(request, response, COOKIE_FROM_ELSEWHERE_LOG);
            case SIGNED_OUT -> reject(request, response, SIGNED_OUT_LOG);
            case UNKNOWN -> reject(request, response, NO_TOKEN_LOG);
        }
    }

    /**
     * A request that sends the token header is judged by the header alone, so a cookie never
     * lets a wrong token in.
     */
    private Caller identify(HttpServletRequest request) {
        String header = request.getHeader(HEADER);
        if (header != null) {
            return token.matches(header) ? Caller.WITH_TOKEN_HEADER : Caller.UNKNOWN;
        }
        Optional<SignInId> signIn = cookie.signInOf(request);
        if (signIn.isEmpty()) {
            return Caller.UNKNOWN;
        }
        if (!SameOriginCheck.passes(request)) {
            return Caller.COOKIE_FROM_ELSEWHERE;
        }
        return signIns.isSignedOut(signIn.get()) ? Caller.SIGNED_OUT : Caller.OWN_PAGE_WITH_COOKIE;
    }

    /** Every refusal is the same 401, so another website learns nothing about the cookie from it. */
    private static void reject(HttpServletRequest request, HttpServletResponse response, String logMessage)
            throws IOException {
        log.warn(logMessage, request.getMethod(), request.getRequestURI());
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setHeader(HttpHeaders.WWW_AUTHENTICATE, CHALLENGE);
        if (CorsConfig.DESKTOP_ORIGIN.equals(request.getHeader(HttpHeaders.ORIGIN))) {
            response.setHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, CorsConfig.DESKTOP_ORIGIN);
            response.addHeader(HttpHeaders.VARY, HttpHeaders.ORIGIN);
        }
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"error\":\"Unauthorized\"}");
    }

    /** A null address is how Spring represents binding to every network interface. */
    private static void requireLoopback(InetAddress bindAddress) {
        if (bindAddress == null || !bindAddress.isLoopbackAddress()) {
            throw new IllegalStateException("TYLER_ACCESS_TOKEN is required when the backend listens beyond loopback");
        }
    }

    private static boolean isPreflight(HttpServletRequest request) {
        return HttpMethod.OPTIONS.matches(request.getMethod())
                && request.getHeader(HttpHeaders.ORIGIN) != null
                && request.getHeader(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD) != null;
    }
}
