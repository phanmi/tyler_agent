package org.tyler.dao.session;

import org.tyler.model.session.SignInId;

import java.util.Set;

/** Persists which sign-ins signed out. A sign-in that is recorded stays recorded: nothing removes one. */
public interface ISignOutDAO {

    /**
     * Records that the sign-in signed out. Recording one that is recorded already changes nothing
     * and is no failure. A null sign-in is an invalid argument.
     */
    void add(SignInId signIn);

    /** Reads every sign-in that signed out. Returns empty when none did. */
    Set<SignInId> loadAll();
}
