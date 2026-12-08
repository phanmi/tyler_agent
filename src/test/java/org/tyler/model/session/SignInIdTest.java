package org.tyler.model.session;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrowsExactly;

/** Tests the form of a sign-in's ID: only 32 lowercase hexadecimal characters make one. */
class SignInIdTest {

    private static final String WELL_FORMED = "0123456789abcdef0123456789abcdef";

    @Test
    void thirtyTwoLowercaseHexadecimalCharactersAreAnId() {
        assertEquals(WELL_FORMED, new SignInId(WELL_FORMED).value());
        assertEquals(Optional.of(new SignInId(WELL_FORMED)), SignInId.parse(WELL_FORMED));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "wrong", "0123456789abcdef0123456789abcde", "0123456789abcdef0123456789abcdef0",
            "0123456789ABCDEF0123456789ABCDEF", "0123456789abcdef0123456789abcdeg", " 0123456789abcdef0123456789abcdef",
            "0123456789abcdef0123456789abcdef\n"})
    void aTextOfAnotherFormIsNoId(String text) {
        var error = assertThrowsExactly(IllegalArgumentException.class, () -> new SignInId(text));

        assertEquals("A sign-in ID must be 32 lowercase hexadecimal characters", error.getMessage());
        assertEquals(Optional.empty(), SignInId.parse(text));
    }
}
