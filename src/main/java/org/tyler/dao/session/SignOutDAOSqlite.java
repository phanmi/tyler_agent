package org.tyler.dao.session;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.tyler.dao.SqlResources;
import org.tyler.exceptionHandler.exception.SQLPersistentException;
import org.tyler.exceptionHandler.exception.SQLReadException;
import org.tyler.model.session.SignInId;

import java.util.HashSet;
import java.util.Set;

/**
 * SQLite persistence for the sign-ins that signed out.
 *
 * <p>The table {@code sign_out} holds one row for each of them, and the ID is its key. The
 * database is the one that {@link org.tyler.config.SessionDatabaseConfig} opens inside the
 * sandbox. The statements and the schema are loaded from {@code db/sign_out/*.sql}.
 */
@Repository
public class SignOutDAOSqlite implements ISignOutDAO {

    private static final Logger log = LoggerFactory.getLogger(SignOutDAOSqlite.class);

    private static final String SQL_DIR = "db/sign_out/";

    private final JdbcTemplate jdbcTemplate;
    private final String sqlInsert;
    private final String sqlSelectAll;

    public SignOutDAOSqlite(@Qualifier("sessionJdbcTemplate") JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
        this.sqlInsert = SqlResources.load(SQL_DIR + "insert.sql");
        this.sqlSelectAll = SqlResources.load(SQL_DIR + "select_all.sql");
        initSchema(SqlResources.load(SQL_DIR + "create_table.sql"));
    }

    private void initSchema(String ddlCreateTable) {
        try {
            // Creating the table is a persistence operation.
            jdbcTemplate.execute(ddlCreateTable);
        } catch (DataAccessException e) {
            throw new SQLPersistentException("Failed to initialize the sign-out schema", e);
        }
        log.debug("SQLite sign_out schema is ready");
    }

    @Override
    public void add(SignInId signIn) {
        if (signIn == null) {
            throw new IllegalArgumentException("Sign-in must not be null");
        }
        try {
            jdbcTemplate.update(sqlInsert, signIn.value());
        } catch (DataAccessException e) {
            throw new SQLPersistentException("Failed to record a sign-out", e);
        }
    }

    @Override
    public Set<SignInId> loadAll() {
        try {
            return new HashSet<>(jdbcTemplate.query(sqlSelectAll,
                    (row, rowNumber) -> new SignInId(row.getString("sign_in_id"))));
        } catch (DataAccessException e) {
            throw new SQLReadException("Failed to read the sign-outs", e);
        }
    }
}
