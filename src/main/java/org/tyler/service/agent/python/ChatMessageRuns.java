package org.tyler.service.agent.python;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.tyler.service.agent.ChatMessageOutcome;
import org.tyler.service.agent.IChatMessageRuns;
import org.tyler.service.agent.protocol.ProtocolException;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * Keeps one entry for each chat message, under the ID that the client made for it. A browser can
 * send a chat request a second time by itself, and a client that lost its connection has to learn
 * what became of its message. Both go by the entry, and never by the words of the message.
 *
 * <p>State, all guarded by {@code lock}: the entries in the order their messages arrived, and the
 * moment from which on every message that arrived still has its entry.
 * <ul>
 *   <li>The first request with an ID makes the entry, as running, and runs the message on its own
 *       thread.</li>
 *   <li>An entry ends once: answered, with the reply, or failed, with the failure. A run that fails
 *       notes on its entry that it may have saved something before its failure reaches the first
 *       request, so an ended entry does not change. One case is outside that: a first request whose
 *       thread is interrupted while it waits for its run ends the entry before the run has ended.
 *       That happens when the server stops, and the entries go with it.</li>
 *   <li>A request whose ID has an entry runs nothing. It waits for the entry's end and gets the
 *       same reply or the same failure. A failed message is therefore not tried again under its
 *       ID.</li>
 *   <li>Above {@link #REMEMBERED_MESSAGES} entries the oldest ended one is dropped, and the memory
 *       then begins where that entry was made. A running entry is never dropped: its own request,
 *       and every repeat of it, still waits for its end.</li>
 * </ul>
 * The entries are in memory only, so a backend that starts knows no message.
 */
public final class ChatMessageRuns implements IChatMessageRuns {
    /**
     * How many messages are remembered. It has to be more than the messages that arrive while one
     * client waits to ask about its message.
     */
    static final int REMEMBERED_MESSAGES = 100;
    private static final Logger log = LoggerFactory.getLogger(ChatMessageRuns.class);

    private final Object lock = new Object();
    private final Map<String, Entry> entries = new LinkedHashMap<>();
    private final LongSupplier nanoTime;
    private long rememberedSinceNanos;

    public ChatMessageRuns() {
        this(System::nanoTime);
    }

    /** @param nanoTime the clock that orders the entries, in nanoseconds, as {@link System#nanoTime} */
    ChatMessageRuns(LongSupplier nanoTime) {
        this.nanoTime = nanoTime;
        rememberedSinceNanos = nanoTime.getAsLong();
    }

    @Override
    public String runOnce(String messageId, Supplier<String> run) {
        Entry entry;
        boolean first;
        synchronized (lock) {
            entry = entries.get(messageId);
            first = entry == null;
            if (first) {
                entry = new Entry(nanoTime.getAsLong());
                entries.put(messageId, entry);
                dropEndedEntriesOverTheLimit();
            }
        }
        if (first) {
            return runAndEnd(entry, run);
        }
        log.info("Chat message {} arrived again: it starts no run and gets what its first request got", messageId);
        entry.awaitEnd();
        return entry.replyOrFailure();
    }

    private static String runAndEnd(Entry entry, Supplier<String> run) {
        try {
            String reply = run.get();
            entry.answer(reply);
            return reply;
        } catch (RuntimeException failure) {
            entry.fail(failure);
            throw failure;
        } catch (Error error) {
            // For example the JVM ran out of memory under the run. The entry has to end all the
            // same, or every repeat and every question about this message would wait for ever.
            entry.fail(new IllegalStateException("The first request for this chat message ended with an error", error));
            throw error;
        }
    }

    @Override
    public void noteMayHaveSaved(String messageId) {
        synchronized (lock) {
            entries.get(messageId).noteMayHaveSaved();
        }
    }

    @Override
    public ChatMessageOutcome outcome(String messageId) {
        Entry entry;
        synchronized (lock) {
            entry = entries.get(messageId);
            if (entry == null) {
                long remembered = nanoTime.getAsLong() - rememberedSinceNanos;
                return new ChatMessageOutcome.Unknown(TimeUnit.NANOSECONDS.toMillis(remembered));
            }
        }
        entry.awaitEnd();
        return entry.outcome();
    }

    /** The caller holds {@code lock}. Entries that still run are passed over, so the map can stay above the limit. */
    private void dropEndedEntriesOverTheLimit() {
        var oldestFirst = entries.values().iterator();
        while (entries.size() > REMEMBERED_MESSAGES && oldestFirst.hasNext()) {
            Entry candidate = oldestFirst.next();
            if (!candidate.hasEnded()) {
                continue;
            }
            oldestFirst.remove();
            // Compared by difference, as System.nanoTime asks for.
            if (candidate.madeAtNanos - rememberedSinceNanos > 0) {
                rememberedSinceNanos = candidate.madeAtNanos;
            }
        }
    }

    /**
     * One message. {@code reply} and {@code failure} are written once, before {@code ended} opens,
     * and read only after it has opened.
     */
    private static final class Entry {
        private final long madeAtNanos;
        private final CountDownLatch ended = new CountDownLatch(1);
        private volatile boolean mayHaveSaved;
        private String reply;
        private RuntimeException failure;

        Entry(long madeAtNanos) {
            this.madeAtNanos = madeAtNanos;
        }

        void answer(String reply) {
            this.reply = reply;
            ended.countDown();
        }

        void fail(RuntimeException failure) {
            this.failure = failure;
            ended.countDown();
        }

        void noteMayHaveSaved() {
            mayHaveSaved = true;
        }

        boolean hasEnded() {
            return ended.getCount() == 0;
        }

        /**
         * Waits on the caller's thread. For a repeat and for a question about the message that is a
         * request thread, and a client that gives its request up does not end the wait. The page
         * gives its question up and asks anew each time it is shown again, so one request thread
         * can wait for each such return.
         *
         * <p>The wait is bounded by the first request: by its wait in the conversation lane and its
         * run's time limit, {@code queueTimeout} and {@code runTimeout} of
         * {@link PythonAgentSettings}.
         */
        void awaitEnd() {
            try {
                ended.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new ProtocolException(ProtocolException.REQUEST_CANCELLED);
            }
        }

        String replyOrFailure() {
            if (failure != null) {
                throw failure;
            }
            return reply;
        }

        ChatMessageOutcome outcome() {
            return failure == null ? new ChatMessageOutcome.Answered(reply) : new ChatMessageOutcome.Failed(mayHaveSaved);
        }
    }
}
