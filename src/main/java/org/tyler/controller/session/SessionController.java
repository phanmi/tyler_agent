package org.tyler.controller.session;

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

/**
 * REST controller for signing a browser in and out.
 *
 * <p>{@link ApiAccessTokenFilter} has already checked the token when a request arrives here, so
 * there is no decision left to make: the controller only puts the cookie on the response, or
 * expires it. The token is in no request body, URL or log line.
 */
@RestController
@RequestMapping("/api/session")
public class SessionController implements ISessionController {

    private static final Logger log = LoggerFactory.getLogger(SessionController.class);

    private final AccessTokenCookie cookie;

    public SessionController(AccessTokenCookie cookie) {
        this.cookie = cookie;
    }

    @Override
    @PostMapping
    public ResponseEntity<Void> signIn(HttpServletResponse response) {
        cookie.issue(response);
        log.info("Signed a browser in");
        return ResponseEntity.noContent().build();
    }

    @Override
    @DeleteMapping
    public ResponseEntity<Void> signOut(HttpServletResponse response) {
        cookie.expire(response);
        log.info("Signed a browser out");
        return ResponseEntity.noContent().build();
    }
}
