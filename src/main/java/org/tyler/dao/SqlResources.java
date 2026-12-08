package org.tyler.dao;

import org.tyler.exceptionHandler.exception.SQLReadException;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Reads the SQL statements that a DAO keeps as classpath resources under {@code db/<feature>/}. */
public final class SqlResources {

    private SqlResources() {
    }

    /**
     * Returns the text of the resource at {@code classpath}, such as {@code db/sign_out/insert.sql}.
     * Throws {@link SQLReadException} when the resource is missing or cannot be read.
     */
    public static String load(String classpath) {
        try (InputStream in = SqlResources.class.getClassLoader().getResourceAsStream(classpath)) {
            if (in == null) {
                throw new SQLReadException("Missing SQL resource: " + classpath);
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new SQLReadException("Failed to read SQL resource: " + classpath, e);
        }
    }
}
