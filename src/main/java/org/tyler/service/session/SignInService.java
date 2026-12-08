package org.tyler.service.session;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.tyler.config.SessionDatabaseConfig;
import org.tyler.dao.session.ISignOutDAO;
import org.tyler.filesandbox.IApplicationOwnedFiles;
import org.tyler.filesandbox.SandboxedSqliteDataSource;
import org.tyler.model.session.SignInId;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Makes the IDs of sign-ins and remembers which of them signed out.
 *
 * <p><b>Design.</b> Signing out tells the browser to drop its cookie, but an answer that arrives
 * afterwards can give the browser the cookie back: the access-token filter renews the cookie on
 * an answer before the request is worked on. So the server has to refuse that cookie itself. It
 * keeps no list of the sign-ins it gave out. It keeps the ones that signed out, and the filter
 * refuses a cookie that carries one of them.
 *
 * <p><b>State.</b> {@code signedOut} is a copy in memory of the table behind {@link ISignOutDAO}.
 * <ul>
 *   <li>It is read from the table once, when the backend starts.</li>
 *   <li>It changes in one way: {@link #signOut} adds an ID to it, and only after the table has
 *       that ID. A write that fails leaves the copy as it was, so the copy never holds a
 *       sign-out that a restart would forget.</li>
 *   <li>Nothing removes an ID. The token in a cookie has no end, so a cookie with that ID can
 *       turn up for as long as the token stays the same.</li>
 * </ul>
 * The filter asks the copy on every cookie request, on the request's thread, while a sign-out
 * adds to it on another. So the copy is a concurrent set, and no request waits for the database.
 */
@Service
public class SignInService implements ISignInService, IApplicationOwnedFiles {

    private static final Logger log = LoggerFactory.getLogger(SignInService.class);

    private final ISignOutDAO signOuts;
    private final String databasePath;
    private final Set<SignInId> signedOut = ConcurrentHashMap.newKeySet();

    public SignInService(ISignOutDAO signOuts, @Value(SessionDatabaseConfig.DATABASE_PATH) String databasePath) {
        this.signOuts = signOuts;
        this.databasePath = databasePath;
        signedOut.addAll(signOuts.loadAll());
        log.info("Read {} signed-out sign-ins", signedOut.size());
    }

    /** The database and what SQLite writes beside it: the model's file tools must reach none of them. */
    @Override
    public List<String> ownedPaths() {
        return SandboxedSqliteDataSource.filesOf(databasePath);
    }

    @Override
    public SignInId newSignIn() {
        return new SignInId(UUID.randomUUID().toString().replace("-", ""));
    }

    @Override
    public void signOut(SignInId signIn) {
        // The table first: a sign-out that only the copy knew would be undone by a restart.
        signOuts.add(signIn);
        signedOut.add(signIn);
        log.info("Recorded that sign-in {} signed out", signIn.value());
    }

    @Override
    public boolean isSignedOut(SignInId signIn) {
        return signedOut.contains(signIn);
    }
}
