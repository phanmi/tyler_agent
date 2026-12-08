package org.tyler.controller.session;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.tyler.filter.AccessTokenCookie;
import org.tyler.filter.ApiAccessTokenFilter;
import org.tyler.model.session.SignInId;
import org.tyler.service.session.ISignInService;

/**
 * REST controller for signing a browser in and out.
 *
 * <p>{@link ApiAccessTokenFilter} has already checked the token when a request arrives here, so
 * the controller does not decide who may call. It gives a browser that signs in a cookie with a
 * sign-in of its own, and it has {@link ISignInService} record the sign-in of a browser that
 * signs out, before it expires the cookie. The token is in no request body, URL or log line.
 */
@RestController
@RequestMapping("/api/session")
public class SessionController implements ISessionController {

    private static final Logger log = LoggerFactory.getLogger(SessionController.class);

    private final AccessTokenCookie cookie;
    private final ISignInService signIns;

    public SessionController(AccessTokenCookie cookie, ISignInService signIns) {
        this.cookie = cookie;
        this.signIns = signIns;
    }

    @Override
    @PostMapping
    public ResponseEntity<Void> signIn(HttpServletResponse response) {
        SignInId signIn = signIns.newSignIn();
        cookie.issue(response, signIn);
        log.info("Signed a browser in as sign-in {}", signIn.value());
        return ResponseEntity.noContent().build();
    }

    @Override
    @DeleteMapping
    public ResponseEntity<Void> signOut(HttpServletRequest request, HttpServletResponse response) {
        // The record comes first. When it cannot be written, the failure leaves here before the
        // cookie is expired, and the browser stays signed in with the cookie that it has.
        cookie.signInOf(request).ifPresent(signIns::signOut);
        cookie.expire(response);
        log.info("Signed a browser out");
        return ResponseEntity.noContent().build();
    }
}
