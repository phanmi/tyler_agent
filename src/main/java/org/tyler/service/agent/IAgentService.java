package org.tyler.service.agent;

/**
 * Agent service contract: accepts a user message and returns the final reply.
 */
public interface IAgentService {

    /**
     * Runs the message and returns its reply. A message runs once for each ID: a call whose ID was
     * used before starts no run, waits until the first call has ended, and returns the same reply
     * or throws the same failure. {@link IChatMessageRuns} keeps what is known about each ID.
     *
     * @param messageId the ID that the client made for this one message
     */
    String ask(String messageId, String message);
}
