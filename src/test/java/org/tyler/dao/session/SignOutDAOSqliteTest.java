package org.tyler.dao.session;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataAccessException;
import org.tyler.config.SessionDatabaseConfig;
import org.tyler.exceptionHandler.exception.SQLPersistentException;
import org.tyler.exceptionHandler.exception.SQLReadException;
import org.tyler.filesandbox.FileSandbox;
import org.tyler.model.session.SignInId;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrowsExactly;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Real SQLite tests for the sign-ins that signed out: what is kept, over a reopening too, and the failures. */
class SignOutDAOSqliteTest {

    private static final String DATABASE = "sign-out.sqlite";
    private static final SignInId FIRST = new SignInId("0123456789abcdef0123456789abcdef");
    private static final SignInId SECOND = new SignInId("fedcba9876543210fedcba9876543210");

    @TempDir Path tempDir;

    private SignOutDAOSqlite newDao() throws Exception {
        var config = new SessionDatabaseConfig();
        return new SignOutDAOSqlite(config.sessionJdbcTemplate(
                config.sessionDataSource(new FileSandbox(tempDir.toString()), DATABASE)));
    }

    @Test
    void recordedSignOutsAreReadBackAlsoAfterTheDatabaseIsOpenedAgain() throws Exception {
        var dao = newDao();
        assertTrue(dao.loadAll().isEmpty());

        dao.add(FIRST);
        dao.add(SECOND);

        assertEquals(Set.of(FIRST, SECOND), dao.loadAll());
        assertEquals(Set.of(FIRST, SECOND), newDao().loadAll());
    }

    @Test
    void recordingASignOutASecondTimeChangesNothingAndIsNoFailure() throws Exception {
        var dao = newDao();
        dao.add(FIRST);

        dao.add(FIRST);

        assertEquals(Set.of(FIRST), dao.loadAll());
    }

    @Test
    void aMissingSignInIsRefusedAndChangesNothing() throws Exception {
        var dao = newDao();
        dao.add(FIRST);

        var error = assertThrowsExactly(IllegalArgumentException.class, () -> dao.add(null));

        assertEquals("Sign-in must not be null", error.getMessage());
        assertEquals(Set.of(FIRST), dao.loadAll());
    }

    @Test
    void storageFailuresKeepTheirReadAndWriteTypesAndTheirCauses() throws Exception {
        var dao = newDao();
        Files.delete(tempDir.resolve(DATABASE));
        Files.createDirectory(tempDir.resolve(DATABASE));

        assertInstanceOf(DataAccessException.class,
                assertThrowsExactly(SQLReadException.class, dao::loadAll).getCause());
        assertInstanceOf(DataAccessException.class,
                assertThrowsExactly(SQLPersistentException.class, () -> dao.add(FIRST)).getCause());
        assertInstanceOf(DataAccessException.class,
                assertThrowsExactly(SQLPersistentException.class, this::newDao).getCause());
    }
}
