package org.tyler.controller.session;

import jakarta.servlet.http.HttpServletRequest;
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
     * Gives the caller's browser the access-token cookie, with a new sign-in in it. The
     * access-token filter has let the request in, so the caller has the token: a browser that
     * signs in sends it in the token header, and a wrong token never reaches this method.
     */
    ResponseEntity<Void> signIn(HttpServletResponse response);

    /**
     * Signs the caller's browser out: the server refuses the sign-in of the cookie that the
     * request carries from now on, and the browser is told to drop the cookie. A caller without
     * the cookie only gets the cookie dropped.
     *
     * <p>When the sign-out cannot be recorded, the answer is the error of a failed database
     * write, and the browser keeps its cookie and stays signed in.
     */
    ResponseEntity<Void> signOut(HttpServletRequest request, HttpServletResponse response);
}
