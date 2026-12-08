package org.tyler.service.session;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.tyler.config.SessionDatabaseConfig;
import org.tyler.dao.session.SignOutDAOSqlite;
import org.tyler.exceptionHandler.exception.SQLPersistentException;
import org.tyler.exceptionHandler.exception.WorkspacePathException;
import org.tyler.filesandbox.FileSandbox;
import org.tyler.model.session.SignInId;
import org.tyler.service.agent.bridge.ProtectedWorkspaceFiles;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrowsExactly;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests which sign-ins count as signed out, over the real SQLite table: after a sign-out, after a
 * restart, and after a sign-out that could not be written.
 */
class SignInServiceTest {

    private static final String DATABASE = "sign-out.sqlite";

    @TempDir Path tempDir;

    /** A service as a backend that starts on this workspace builds it. */
    private SignInService start() throws Exception {
        var config = new SessionDatabaseConfig();
        var dao = new SignOutDAOSqlite(config.sessionJdbcTemplate(
                config.sessionDataSource(new FileSandbox(tempDir.toString()), DATABASE)));
        return new SignInService(dao, DATABASE);
    }

    /** From here on the database can be neither read nor written. */
    private void breakTheDatabase() throws Exception {
        Files.delete(tempDir.resolve(DATABASE));
        Files.createDirectory(tempDir.resolve(DATABASE));
    }

    @Test
    void everySignInGetsAnIdOfItsOwn() throws Exception {
        SignInService service = start();

        assertNotEquals(service.newSignIn(), service.newSignIn());
    }

    @Test
    void aSignInCountsAsSignedOutOnceItSignedOutAndNoOtherDoes() throws Exception {
        SignInService service = start();
        SignInId signedOut = service.newSignIn();
        SignInId other = service.newSignIn();
        assertFalse(service.isSignedOut(signedOut));

        service.signOut(signedOut);

        assertTrue(service.isSignedOut(signedOut));
        assertFalse(service.isSignedOut(other));
    }

    @Test
    void aBackendThatStartsLaterStillKnowsWhoSignedOut() throws Exception {
        SignInService before = start();
        SignInId signedOut = before.newSignIn();
        SignInId other = before.newSignIn();
        before.signOut(signedOut);

        SignInService afterRestart = start();

        assertTrue(afterRestart.isSignedOut(signedOut));
        assertFalse(afterRestart.isSignedOut(other));
    }

    @Test
    void signingOutTwiceIsNoFailure() throws Exception {
        SignInService service = start();
        SignInId signIn = service.newSignIn();
        service.signOut(signIn);

        assertDoesNotThrow(() -> service.signOut(signIn));
        assertTrue(service.isSignedOut(signIn));
    }

    @Test
    void aSignOutThatCannotBeWrittenFailsAndLeavesTheSignInSignedIn() throws Exception {
        SignInService service = start();
        SignInId earlier = service.newSignIn();
        SignInId signIn = service.newSignIn();
        service.signOut(earlier);
        breakTheDatabase();

        assertThrowsExactly(SQLPersistentException.class, () -> service.signOut(signIn));

        assertFalse(service.isSignedOut(signIn));
        // Asking needs no database: what the service read and recorded before still answers.
        assertTrue(service.isSignedOut(earlier));
    }

    @ParameterizedTest
    @ValueSource(strings = {"sign-out.sqlite", "sign-out.sqlite-journal", "sign-out.sqlite-wal", "sign-out.sqlite-shm"})
    void theModelsFileToolsAreRefusedTheDatabaseAndWhatSqliteWritesBesideIt(String path) throws Exception {
        var files = new ProtectedWorkspaceFiles(new FileSandbox(tempDir.toString()), List.of(start()));

        var error = assertThrowsExactly(WorkspacePathException.class, () -> files.requireUnprotected(path));

        assertEquals(ProtectedWorkspaceFiles.RESERVED_MESSAGE, error.getMessage());
    }
}
