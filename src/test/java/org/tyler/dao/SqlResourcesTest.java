package org.tyler.dao;

import org.junit.jupiter.api.Test;
import org.tyler.exceptionHandler.exception.SQLReadException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrowsExactly;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Tests reading a DAO's SQL from the classpath, and what a missing statement raises. */
class SqlResourcesTest {

    @Test
    void aStatementIsReadAsItsFileHasIt() {
        String sql = SqlResources.load("db/sign_out/select_all.sql");

        assertTrue(sql.startsWith("SELECT sign_in_id"), sql);
        assertTrue(sql.contains("FROM sign_out"), sql);
    }

    @Test
    void aMissingStatementIsAReadFailureThatNamesTheResource() {
        var error = assertThrowsExactly(SQLReadException.class, () -> SqlResources.load("db/sign_out/missing.sql"));

        assertEquals("Missing SQL resource: db/sign_out/missing.sql", error.getMessage());
    }
}
