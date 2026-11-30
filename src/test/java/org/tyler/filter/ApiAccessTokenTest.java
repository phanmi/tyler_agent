package org.tyler.filter;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Tests which values the configured token accepts, and that a malformed one stops startup. */
class ApiAccessTokenTest {

    private static final String TOKEN = "0123456789abcdef".repeat(4);

    @Test
    void onlyTheConfiguredValueMatches() {
        ApiAccessToken token = new ApiAccessToken(TOKEN);

        assertTrue(token.isConfigured());
        assertTrue(token.matches(TOKEN));
        assertFalse(token.matches(TOKEN.toUpperCase(Locale.ROOT)));
        assertFalse(token.matches(null));
    }

    @ParameterizedTest
    @NullAndEmptySource
    void withNoTokenConfiguredNothingMatches(String configured) {
        ApiAccessToken token = new ApiAccessToken(configured);

        assertFalse(token.isConfigured());
        assertNull(token.value());
        // An empty or missing value must not count as "the same as no token".
        assertFalse(token.matches(""));
        assertFalse(token.matches(null));
        assertFalse(token.matches(TOKEN));
    }

    @ParameterizedTest
    @ValueSource(strings = {"short", "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF",
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdeg", " "})
    void aMalformedTokenStopsStartupWithoutBeingEchoed(String configured) {
        var error = assertThrows(IllegalStateException.class, () -> new ApiAccessToken(configured));
        assertFalse(error.getMessage().contains("0123456789") || error.getMessage().contains("short"));
    }
}
