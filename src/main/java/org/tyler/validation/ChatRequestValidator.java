package org.tyler.validation;

import org.springframework.stereotype.Component;
import org.tyler.controller.agent.IAgentController.ChatRequest;

import java.util.regex.Pattern;

/**
 * Rules for a chat request. Every request must carry the ID that its client made for the message,
 * because the backend runs a message once for each ID.
 */
@Component
public final class ChatRequestValidator implements IValidator<ChatRequest> {
    /** The form of the worker's session ID: random, and the same length in every client. */
    private static final Pattern MESSAGE_ID = Pattern.compile("[0-9a-f]{32}");
    private static final String INVALID_MESSAGE_ID = "messageId must be 32 lowercase hexadecimal characters";
    private static final String BLANK_MESSAGE = "message must not be blank";

    @Override
    public void validate(ChatRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Chat request must not be null");
        }
        // The value is not repeated in the error: it can be anything a client sent.
        if (request.messageId() == null || !MESSAGE_ID.matcher(request.messageId()).matches()) {
            throw new IllegalArgumentException(INVALID_MESSAGE_ID);
        }
        if (request.message() == null || request.message().isBlank()) {
            throw new IllegalArgumentException(BLANK_MESSAGE);
        }
    }
}
