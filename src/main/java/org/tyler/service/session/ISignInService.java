package org.tyler.service.session;

import org.tyler.model.session.SignInId;

/**
 * Tells one browser's sign-in from another's, and knows which of them signed out.
 *
 * <p>The access token is the proof that a caller may use the API, and every signed-in browser
 * holds the same one. A sign-in's ID proves nothing. It only says which sign-in a cookie
 * belongs to, so that signing one browser out ends that browser's cookie and no other.
 */
public interface ISignInService {

    /** Returns a new ID, for a browser that signs in now. Nothing is kept about it until it signs out. */
    SignInId newSignIn();

    /**
     * Records that the sign-in signed out, for good and over a restart. From its return on,
     * {@link #isSignedOut} is true for the sign-in. Signing out twice is no failure.
     *
     * @throws org.tyler.exceptionHandler.exception.SQLPersistentException when the record could not
     *         be written. The sign-in then still counts as signed in.
     */
    void signOut(SignInId signIn);

    /** Returns whether the sign-in signed out. It asks no storage, so it cannot fail or wait. */
    boolean isSignedOut(SignInId signIn);
}
