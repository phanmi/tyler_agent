package org.tyler.filter;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.regex.Pattern;

/**
 * The access token this backend was started with, if any.
 *
 * <p>This is the one reader of {@code agent.access-token}, so the header check and the cookie
 * cannot hold different values. The value stays inside this package: other code asks whether a
 * supplied value {@link #matches}, and only {@link AccessTokenCookie} reads it, to put it in the
 * cookie. It is never logged, and a malformed value stops startup without being echoed.
 */
@Component
public class ApiAccessToken {

    /** 32 random bytes written as lowercase hexadecimal. */
    private static final Pattern FORMAT = Pattern.compile("[0-9a-f]{64}");

    /** Null when no token is configured. */
    private final String value;

    public ApiAccessToken(@Value("${agent.access-token:}") String value) {
        if (value == null || value.isEmpty()) {
            this.value = null;
            return;
        }
        // Refuse to start rather than run with a token that is easier to guess than intended.
        if (!FORMAT.matcher(value).matches()) {
            throw new IllegalStateException("TYLER_ACCESS_TOKEN must be 64 lowercase hexadecimal characters");
        }
        this.value = value;
    }

    public boolean isConfigured() {
        return value != null;
    }

    /**
     * Returns whether {@code supplied} is the configured token. A missing value never matches,
     * and nothing matches when no token is configured.
     */
    public boolean matches(String supplied) {
        if (value == null || supplied == null) {
            return false;
        }
        // Constant-time comparison so response timing reveals nothing about the token.
        return MessageDigest.isEqual(value.getBytes(StandardCharsets.US_ASCII),
                supplied.getBytes(StandardCharsets.UTF_8));
    }

    /** The token itself, or null when none is configured. Only the cookie carries it out. */
    String value() {
        return value;
    }
}
