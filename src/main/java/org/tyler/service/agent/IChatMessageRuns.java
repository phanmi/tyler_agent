package org.tyler.service.agent;

import java.util.function.Supplier;

/**
 * Remembers chat messages by the ID that the client made for each, so that a message runs once
 * however often its request arrives, and so that a client can ask what became of it.
 */
public interface IChatMessageRuns {

    /**
     * Runs the message when no request with this ID arrived before, and returns its reply. A
     * request whose ID arrived before starts no run: it waits until the first request has ended,
     * and then returns the same reply or throws the same failure.
     *
     * @param run runs the message and returns its reply. It is called at most once for an ID.
     */
    String runOnce(String messageId, Supplier<String> run);

    /**
     * Records that the run of this message may have saved something. Only the run itself calls
     * this, while it runs, so that a failure which follows is remembered with it.
     */
    void noteMayHaveSaved(String messageId);

    /**
     * Tells what became of a message. Never starts a run. For a message that still runs, the call
     * waits until the run has ended. An ID that no request carried is unknown, whatever its form.
     */
    ChatMessageOutcome outcome(String messageId);
}
