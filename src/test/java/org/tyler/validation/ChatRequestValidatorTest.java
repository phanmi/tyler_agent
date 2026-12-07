package org.tyler.validation;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.tyler.controller.agent.IAgentController.ChatRequest;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrowsExactly;

class ChatRequestValidatorTest {
    private static final String MESSAGE_ID = "0123456789abcdef0123456789abcdef";
    private final ChatRequestValidator validator = new ChatRequestValidator();

    @Test
    void acceptsAnIdOf32LowercaseHexadecimalCharactersWithAMessage() {
        assertDoesNotThrow(() -> validator.validate(new ChatRequest(MESSAGE_ID, "hello")));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {
            "",
            "0123456789abcdef0123456789abcde",      // one character short
            "0123456789abcdef0123456789abcdef0",    // one character long
            "0123456789ABCDEF0123456789ABCDEF",     // uppercase
            "0123456789abcdef0123456789abcdeg",     // not hexadecimal
            "01234567-89ab-cdef-0123-456789abcdef", // a UUID with its hyphens
            " 0123456789abcdef0123456789abcdef"})   // not trimmed
    void rejectsAnIdOfAnotherFormAndNamesTheField(String messageId) {
        var error = assertThrowsExactly(IllegalArgumentException.class,
                () -> validator.validate(new ChatRequest(messageId, "hello")));
        // The same text for every value: what the client sent is not repeated in it.
        assertEquals("messageId must be 32 lowercase hexadecimal characters", error.getMessage());
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "   ", "\n\t"})
    void rejectsAMessageWithoutWords(String message) {
        var error = assertThrowsExactly(IllegalArgumentException.class,
                () -> validator.validate(new ChatRequest(MESSAGE_ID, message)));
        assertEquals("message must not be blank", error.getMessage());
    }

    @Test
    void rejectsARequestThatIsMissing() {
        var error = assertThrowsExactly(IllegalArgumentException.class, () -> validator.validate(null));
        assertEquals("Chat request must not be null", error.getMessage());
    }
}
