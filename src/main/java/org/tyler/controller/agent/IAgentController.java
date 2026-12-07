package org.tyler.controller.agent;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.tyler.model.chat.ChatMessage;
import org.tyler.service.agent.ChatMessageOutcome;

import java.util.List;

/**
 * REST contract for agent operations.
 */
public interface IAgentController {

    ChatResponse chat(ChatRequest request);

    /** Tells what became of one chat message. It starts no run, and waits while the message runs. */
    MessageOutcomeResponse messageOutcome(String messageId);

    List<ChatMessage> history();

    List<ChatMessage> clearHistory();

    /**
     * @param messageId the ID that the client made for this one message: 32 lowercase hexadecimal
     *                  characters. A request that arrives again with the same ID starts no second run.
     */
    record ChatRequest(String messageId, String message) {}

    record ChatResponse(String reply) {}

    /**
     * What became of a chat message. Only the field of the state is sent:
     * {@code reply} with "answered", {@code saved} with "failed", {@code remembersForMs} with "unknown".
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record MessageOutcomeResponse(String state, String reply, Boolean saved, Long remembersForMs) {
        static final String ANSWERED = "answered";
        static final String FAILED = "failed";
        static final String UNKNOWN = "unknown";

        static MessageOutcomeResponse of(ChatMessageOutcome outcome) {
            return switch (outcome) {
                case ChatMessageOutcome.Answered answered ->
                        new MessageOutcomeResponse(ANSWERED, answered.reply(), null, null);
                case ChatMessageOutcome.Failed failed ->
                        new MessageOutcomeResponse(FAILED, null, failed.saved(), null);
                case ChatMessageOutcome.Unknown unknown ->
                        new MessageOutcomeResponse(UNKNOWN, null, null, unknown.remembersForMs());
            };
        }
    }
}
