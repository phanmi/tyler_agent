package org.tyler.service.agent.python;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.tyler.service.agent.ChatMessageOutcome;
import org.tyler.service.agent.protocol.ProtocolException;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;
import static org.tyler.service.agent.python.ChatMessageRuns.REMEMBERED_MESSAGES;
import static org.tyler.service.agent.python.WorkerTestSupport.await;

/** A request that waits on an entry which never ends would wait for ever, so every test has a time limit. */
@Timeout(20)
class ChatMessageRunsTest {
    private static final String ID = "0123456789abcdef0123456789abcdef";
    private final AtomicLong nowMillis = new AtomicLong();
    private final ChatMessageRuns runs = new ChatMessageRuns(() -> TimeUnit.MILLISECONDS.toNanos(nowMillis.get()));
    private final AtomicInteger started = new AtomicInteger();
    private final CountDownLatch entered = new CountDownLatch(1);
    private final CountDownLatch release = new CountDownLatch(1);

    @AfterEach
    void letAHeldRunEnd() {
        release.countDown();
    }

    @Test
    void aMessageRunsOnceAndItsRepeatGetsTheFirstReply() {
        assertEquals("reply", runs.runOnce(ID, counted(() -> "reply")));
        assertEquals("reply", runs.runOnce(ID, counted(() -> "the reply of a second run")));
        assertEquals(1, started.get());
        assertEquals(new ChatMessageOutcome.Answered("reply"), runs.outcome(ID));
    }

    @Test
    void anotherIdIsAnotherMessageAndRuns() {
        runs.runOnce(ID, counted(() -> "reply"));
        runs.runOnce("another", counted(() -> "reply"));
        assertEquals(2, started.get());
    }

    @Test
    void aRepeatThatArrivesWhileTheFirstRunGoesOnWaitsForItAndStartsNoRun() throws Exception {
        var first = CompletableFuture.supplyAsync(() -> runs.runOnce(ID, counted(this::heldReply)));
        assertTrue(entered.await(5, TimeUnit.SECONDS));
        var repeat = new FutureTask<>(() -> runs.runOnce(ID, counted(() -> "the reply of a second run")));
        Thread waiting = Thread.ofPlatform().start(repeat);
        await(() -> waiting.getState() == Thread.State.WAITING);
        assertFalse(repeat.isDone());
        release.countDown();
        assertEquals("reply", first.get(5, TimeUnit.SECONDS));
        assertEquals("reply", repeat.get(5, TimeUnit.SECONDS));
        assertEquals(1, started.get());
    }

    @Test
    void aFailedMessageStaysFailedAndItsRepeatGetsTheSameFailure() {
        var failure = new IllegalStateException("synthetic failure");
        assertSame(failure, assertThrowsExactly(IllegalStateException.class,
                () -> runs.runOnce(ID, counted(() -> { throw failure; }))));
        assertSame(failure, assertThrowsExactly(IllegalStateException.class,
                () -> runs.runOnce(ID, counted(() -> "the reply of a second run"))));
        assertEquals(1, started.get());
        assertEquals(new ChatMessageOutcome.Failed(false), runs.outcome(ID));
    }

    @Test
    void aFailedMessageWhoseRunNotedASaveIsToldAsSaved() {
        assertThrowsExactly(IllegalStateException.class, () -> runs.runOnce(ID, () -> {
            runs.noteMayHaveSaved(ID);
            throw new IllegalStateException("synthetic failure after a save");
        }));
        assertEquals(new ChatMessageOutcome.Failed(true), runs.outcome(ID));
    }

    /** An error is not a failure of the message's own. The entry ends all the same, so nothing waits for ever. */
    @Test
    void aRunThatEndsWithAnErrorEndsItsEntry() {
        var error = new Error("synthetic error");
        assertSame(error, assertThrowsExactly(Error.class, () -> runs.runOnce(ID, () -> { throw error; })));
        var repeated = assertThrowsExactly(IllegalStateException.class, () -> runs.runOnce(ID, () -> "reply"));
        assertSame(error, repeated.getCause());
        assertEquals(new ChatMessageOutcome.Failed(false), runs.outcome(ID));
    }

    @Test
    void theQuestionWaitsWhileTheMessageRunsAndStartsNoRun() throws Exception {
        var first = CompletableFuture.supplyAsync(() -> runs.runOnce(ID, counted(this::heldReply)));
        assertTrue(entered.await(5, TimeUnit.SECONDS));
        var question = new FutureTask<>(() -> runs.outcome(ID));
        Thread waiting = Thread.ofPlatform().start(question);
        await(() -> waiting.getState() == Thread.State.WAITING);
        assertFalse(question.isDone());
        release.countDown();
        assertEquals(new ChatMessageOutcome.Answered("reply"), question.get(5, TimeUnit.SECONDS));
        assertEquals("reply", first.get(5, TimeUnit.SECONDS));
        assertEquals(1, started.get());
    }

    @Test
    void aWaitingRepeatThatIsInterruptedGivesUpAndTheRunGoesOn() throws Exception {
        var first = CompletableFuture.supplyAsync(() -> runs.runOnce(ID, counted(this::heldReply)));
        assertTrue(entered.await(5, TimeUnit.SECONDS));
        var repeat = new FutureTask<>(() -> assertThrowsExactly(ProtocolException.class,
                () -> runs.runOnce(ID, counted(() -> "the reply of a second run"))).code());
        Thread waiting = Thread.ofPlatform().start(repeat);
        await(() -> waiting.getState() == Thread.State.WAITING);
        waiting.interrupt();
        assertEquals("REQUEST_CANCELLED", repeat.get(5, TimeUnit.SECONDS));
        release.countDown();
        assertEquals("reply", first.get(5, TimeUnit.SECONDS));
        assertEquals(new ChatMessageOutcome.Answered("reply"), runs.outcome(ID));
        assertEquals(1, started.get());
    }

    @Test
    void anIdThatNeverArrivedIsUnknownAndTheMemoryGoesBackToTheStart() {
        nowMillis.set(2_500);
        assertEquals(new ChatMessageOutcome.Unknown(2_500), runs.outcome(ID));
        runs.runOnce("another", () -> "reply");
        nowMillis.set(4_000);
        assertEquals(new ChatMessageOutcome.Unknown(4_000), runs.outcome(ID));
    }

    @Test
    void aboveTheLimitTheOldestEndedEntryIsDroppedAndTheMemoryBeginsWhereItWasMade() {
        for (int number = 0; number < REMEMBERED_MESSAGES; number++) {
            nowMillis.set(100 + number);
            runs.runOnce("ended-" + number, () -> "reply");
        }
        assertEquals(new ChatMessageOutcome.Answered("reply"), runs.outcome("ended-0"));

        nowMillis.set(1_000);
        runs.runOnce("newest", () -> "reply");

        nowMillis.set(1_500);
        // "ended-0" was made at 100, so the memory now goes back 1,400 milliseconds.
        assertEquals(new ChatMessageOutcome.Unknown(1_400), runs.outcome("ended-0"));
        assertEquals(new ChatMessageOutcome.Answered("reply"), runs.outcome("ended-1"));
        assertEquals(new ChatMessageOutcome.Answered("reply"), runs.outcome("newest"));
    }

    @Test
    void anEntryThatStillRunsIsNotDroppedAndTheOldestEndedOneGoesInstead() throws Exception {
        nowMillis.set(100);
        var first = CompletableFuture.supplyAsync(() -> runs.runOnce(ID, counted(this::heldReply)));
        assertTrue(entered.await(5, TimeUnit.SECONDS));
        for (int number = 0; number < REMEMBERED_MESSAGES; number++) {
            nowMillis.set(200 + number);
            runs.runOnce("ended-" + number, () -> "reply");
        }

        nowMillis.set(1_000);
        // "ended-0" was made at 200. The running entry is older, and is still known.
        assertEquals(new ChatMessageOutcome.Unknown(800), runs.outcome("ended-0"));
        release.countDown();
        assertEquals("reply", first.get(5, TimeUnit.SECONDS));
        assertEquals("reply", runs.runOnce(ID, counted(() -> "the reply of a second run")));
        assertEquals(1, started.get());
    }

    private Supplier<String> counted(Supplier<String> run) {
        return () -> {
            started.incrementAndGet();
            return run.get();
        };
    }

    private String heldReply() {
        entered.countDown();
        try {
            assertTrue(release.await(10, TimeUnit.SECONDS));
        } catch (InterruptedException e) {
            throw new AssertionError("The held run was interrupted", e);
        }
        return "reply";
    }
}
