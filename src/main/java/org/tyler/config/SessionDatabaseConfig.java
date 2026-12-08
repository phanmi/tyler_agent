package org.tyler.config;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.tyler.filesandbox.IFileSandboxPath;
import org.tyler.filesandbox.SandboxedSqliteDataSource;

import javax.sql.DataSource;

/**
 * Opens the database that remembers which sign-ins signed out. It is a database of its own in
 * the workspace, so it is on the server's data volume and is there after a restart.
 *
 * <p>Each write is one statement, so there is no transaction manager, unlike
 * {@link FoodDatabaseConfig}.
 */
@Configuration
public class SessionDatabaseConfig {

    /**
     * The setting for the database's path inside the workspace, with its default. The default is
     * declared here and nowhere else: whoever needs the path injects this.
     */
    public static final String DATABASE_PATH = "${session.database-path:sign-out.sqlite}";

    @Bean
    public DataSource sessionDataSource(IFileSandboxPath sandbox, @Value(DATABASE_PATH) String dbFile) {
        return new SandboxedSqliteDataSource(sandbox, dbFile);
    }

    @Bean
    public JdbcTemplate sessionJdbcTemplate(@Qualifier("sessionDataSource") DataSource source) {
        return new JdbcTemplate(source);
    }
}
