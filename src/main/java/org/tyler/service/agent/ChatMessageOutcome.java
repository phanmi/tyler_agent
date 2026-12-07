package org.tyler.service.agent;

/** What became of one chat message, as {@link IChatMessageRuns#outcome} tells it. */
public sealed interface ChatMessageOutcome {

    /** The run ended with a reply, and the exchange is saved in the conversation. */
    record Answered(String reply) implements ChatMessageOutcome {
    }

    /**
     * The run ended without a reply, or the message failed before its run started.
     *
     * @param saved whether the run may have saved something: a write that is confirmed, or one
     *              whose end is not known. Sending the message again could then save it twice.
     */
    record Failed(boolean saved) implements ChatMessageOutcome {
    }

    /**
     * No request with this ID is remembered.
     *
     * @param remembersForMs for how many milliseconds, up to now, every message that arrived is
     *                       still remembered. A message that was sent inside that time and is not
     *                       known has not arrived. For one that was sent before, nothing is known.
     */
    record Unknown(long remembersForMs) implements ChatMessageOutcome {
    }
}
