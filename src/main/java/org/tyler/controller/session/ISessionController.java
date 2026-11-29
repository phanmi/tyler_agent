package org.tyler.controller.session;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;

/**
 * REST contract for signing a browser in and out.
 *
 * <p>A page served from the API's own origin cannot keep the access token where its scripts
 * cannot read it, so it sends the token once and the backend answers with a cookie.
 */
public interface ISessionController {

    /**
     * Gives the caller's browser the access-token cookie. The access-token filter has let the
     * request in, so the caller has the token: a browser that signs in sends it in the token
     * header, and a wrong token never reaches this method.
     */
    ResponseEntity<Void> signIn(HttpServletResponse response);

    /** Tells the caller's browser to drop the access-token cookie. */
    ResponseEntity<Void> signOut(HttpServletResponse response);
}
