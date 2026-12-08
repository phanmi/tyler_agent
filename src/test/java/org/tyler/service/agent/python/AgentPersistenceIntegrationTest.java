package org.tyler.service.agent.python;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.tyler.service.apiKey.IApiKeyService;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.tyler.service.agent.python.PersistenceTestApplication.*;
import static org.tyler.service.agent.python.WorkerTestSupport.await;
import static org.tyler.service.agent.python.WorkerTestSupport.messageId;

/** Full HTTP -> Python model loop -> Java services -> temporary SQLite/history integration. */
class AgentPersistenceIntegrationTest {
    @TempDir Path workspace;
    private static final String FOOD_DATE = "/api/food?date=2026-10-19";
    private static final String HISTORY = "/api/agent/history";
    private static final String PREVIEW = "/api/workouts/plan?startDate=2026-10-19&goal=general_fitness&equipment=bodyweight";

    @Test
    void equalFoodEntriesAppendHaveStableIdsAndSupportCalendarDeletion() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            JsonNode output = JSON.readTree(reply(app.chat("food", 200)).path("outputs").get(0).asText())
                    .path("recorded").get(0);
            JsonNode first = app.get(FOOD_DATE).get(0);
            assertEquals(first.path("food"), output);
            // The same words under another ID are another message, and run again.
            app.chat("food", 200);
            JsonNode records = app.get(FOOD_DATE);
            assertEquals(2, records.size());
            assertEquals(first, records.get(0));
            assertNotEquals(first.path("id"), records.get(1).path("id"));
            assertEquals(first.path("food"), records.get(1).path("food"));
            assertEquals(4, app.get(HISTORY).size());
            assertEquals(app.get(HISTORY), JSON.readTree(Files.readString(workspace.resolve("chat-history.json"))));
            assertTrue(app.http("DELETE", "/api/food/" + first.path("id").asLong(), null, 200).asBoolean());
            assertEquals(records.get(1), app.get(FOOD_DATE).get(0));
            assertTrue(app.http("DELETE", "/api/food/date/2026-10-19", null, 200).asBoolean());
            assertTrue(app.get(FOOD_DATE).isEmpty());
        }
    }

    @Test
    void planPreviewIsReadOnlyAndRepeatedSavePreservesIdsAndManualEdits() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            JdbcTemplate jdbc = jdbc(app);
            assertEquals(7, app.get(PREVIEW).path("days").size());
            assertEquals(0, count(jdbc));
            JsonNode savedPlan = JSON.readTree(reply(app.chat("plan", 200)).path("outputs").get(0).asText());
            assertEquals(app.get(PREVIEW), savedPlan);
            assertEquals(12, count(jdbc));
            JsonNode record = app.get("/api/workouts?date=2026-10-19").get(0);
            var edited = record.path("workout").deepCopy();
            ((com.fasterxml.jackson.databind.node.ObjectNode) edited).put("rep", "4X8").put("weight", 15.5);
            app.http("PUT", "/api/workouts/" + record.path("id").asLong(), edited.toString(), 200);
            var snapshot = jdbc.queryForList("SELECT * FROM workout_record ORDER BY id");
            app.chat("plan", 200);
            assertEquals(snapshot, jdbc.queryForList("SELECT * FROM workout_record ORDER BY id"));
            assertEquals(edited, app.get("/api/workouts?date=2026-10-19").get(0).path("workout"));
            app.get(PREVIEW);
            assertEquals(snapshot, jdbc.queryForList("SELECT * FROM workout_record ORDER BY id"));
            assertEquals(4, app.get(HISTORY).size());
        }
    }

    @Test
    void planInsertFailureRollsBackEarlierInsertsAndPreservesPreexistingWorkouts() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            app.http("POST", "/api/workouts", """
                    {"workoutName":"User exercise","rep":"4X8","weight":15.5,"workoutDate":"2026-10-19"}
                    """, 201);
            JdbcTemplate jdbc = jdbc(app);
            var before = jdbc.queryForList("SELECT * FROM workout_record ORDER BY id");
            try (var sql = getClass().getResourceAsStream("/agent-integration/fail-plan.sql")) {
                assertNotNull(sql);
                jdbc.execute(new String(sql.readAllBytes(), StandardCharsets.UTF_8));
            }
            // The trigger fails only after the pre-existing row plus two plan rows are visible
            // inside the transaction. A new connection after HTTP failure must see neither insert.
            JsonNode error = app.chat("plan", 500);
            assertEquals("Database operation failed. Please try again later", error.path("error").asText());
            assertEquals(before, jdbc.queryForList("SELECT * FROM workout_record ORDER BY id"));
            assertTrue(app.get(HISTORY).isEmpty());
            jdbc.execute("DROP TRIGGER fail_integration_plan");
            app.chat("plan", 200);
            assertEquals(13, count(jdbc));
            assertEquals(before.getFirst(), jdbc.queryForList("SELECT * FROM workout_record ORDER BY id").getFirst());
        }
    }

    @Test
    void foodListInsertFailureRollsBackEarlierInsertsAndPreservesPreexistingFood() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            app.chat("food", 200);
            JsonNode before = app.get(FOOD_DATE);
            JdbcTemplate jdbc = app.context.getBean("foodJdbcTemplate", JdbcTemplate.class);
            try (var sql = getClass().getResourceAsStream("/agent-integration/fail-food-list.sql")) {
                assertNotNull(sql);
                jdbc.execute(new String(sql.readAllBytes(), StandardCharsets.UTF_8));
            }
            // The trigger fails only after the pre-existing row plus the list's first food are
            // visible inside the transaction. A new connection after HTTP failure must not see it.
            JsonNode error = app.chat("food_list", 500);
            assertEquals("Database operation failed. Please try again later", error.path("error").asText());
            assertEquals(before, app.get(FOOD_DATE));
            assertEquals(2, app.get(HISTORY).size());
            jdbc.execute("DROP TRIGGER fail_integration_food_list");
            JsonNode recorded = JSON.readTree(reply(app.chat("food_list", 200)).path("outputs").get(0).asText())
                    .path("recorded");
            JsonNode records = app.get(FOOD_DATE);
            assertEquals(3, records.size());
            assertEquals(before.get(0), records.get(0));
            // One recordFood call saved both foods, in the model's order.
            assertEquals(List.of(records.get(1).path("food"), records.get(2).path("food")),
                    List.of(recorded.get(0), recorded.get(1)));
            assertEquals("Banana", recorded.get(1).path("genericInfo").path("foodName").asText());
        }
    }

    /**
     * The last column is what the backend tells about the failed message: whether its run may have
     * saved something. That is the ledger's word, and the ledger takes every write operation that
     * threw for a write whose end is not known, also when it saved nothing.
     */
    @ParameterizedTest
    @CsvSource({"negative_food,400,Invalid agent request,true", "invalid_date,400,Invalid agent request,true",
            "missing_food,400,Invalid agent request,true", "second_food_negative,400,Invalid agent request,true",
            "missing_plan,400,Invalid agent request,true",
            "auth_failure,401,This API key is invalid or unavailable,false",
            "provider_failure,500,Internal server error. Please try again later,false",
            "unanswered_check,502,The model could not complete a required check. Please try again,false",
            "file_failure,500,Failed to read file: Agent file read failed,false"})
    void failuresKeepHttpClassificationAndDoNotSaveHistory(String scenario, int status, String message,
                                                           boolean maySaved) throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            String id = messageId();
            JsonNode error = app.chat(id, scenario, status);
            assertEquals(message, error.path("error").asText());
            assertEquals(1, error.size());
            assertFalse(error.toString().contains("SYNTHETIC"));
            assertEquals(failed(maySaved), app.outcome(id));
            // The same request once more gets the failure of the first, with its status.
            assertEquals(error, app.chat(id, scenario, status));
            assertTrue(app.get(HISTORY).isEmpty());
            assertTrue(app.get(FOOD_DATE).isEmpty());
            assertEquals(0, count(jdbc(app)));
            // The same worker can serve a clean request after an ordinary terminal failure.
            assertEquals(0, reply(app.chat("reply", 200)).path("historySize").asInt());
            assertEquals(2, app.get(HISTORY).size());
        }
    }

    @Test
    void aCheckThatFailsAfterAnEarlierCallSavedWarnsBeforeTheMessageIsSentAgain() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            String id = messageId();
            JsonNode error = app.chat(id, "saved_then_unanswered_check", 502);
            assertEquals("The model could not complete a required check. Some foods from this message may "
                    + "already be saved. Check the Calendar before sending it again", error.path("error").asText());
            assertEquals(failed(true), app.outcome(id));
            // The same request once more gets the same failure, and its food is not saved again.
            assertEquals(error, app.chat(id, "saved_then_unanswered_check", 502));
            // The first recordFood call saved its food before the second call's date check failed.
            // History has no record of the message, so sending it again would save that food twice.
            assertEquals(1, app.get(FOOD_DATE).size());
            assertEquals(1, app.gate.foodCalls.get());
            assertTrue(app.get(HISTORY).isEmpty());
        }
    }

    @Test
    void schemaMismatchedToolCallsGoBackToTheModelWithoutSideEffects() throws Exception {
        byte[] notes = "retain-me".getBytes(StandardCharsets.UTF_8);
        Files.write(workspace.resolve("notes.txt"), notes);
        Files.writeString(workspace.resolve("123"), "numeric path target");
        try (var app = new PersistenceTestApplication(workspace)) {
            int exchanges = 0;
            for (String scenario : List.of("food_wrong_types", "plan_preview", "file_object_content",
                    "file_array_content", "file_numeric_path")) {
                JsonNode outputs = reply(app.chat(scenario, 200)).path("outputs");
                assertEquals(1, outputs.size(), scenario);
                String rejection = JSON.readTree(outputs.get(0).asText()).path("error").asText();
                assertTrue(rejection.startsWith("Tool call rejected"), scenario + ": " + rejection);
                assertArrayEquals(notes, Files.readAllBytes(workspace.resolve("notes.txt")), scenario);
                assertFalse(Files.exists(workspace.resolve("new-note.txt")), scenario);
                assertTrue(app.get(FOOD_DATE).isEmpty(), scenario);
                assertEquals(0, count(jdbc(app)), scenario);
                // The run itself completed, so its exchange is saved like any other reply.
                exchanges++;
                assertEquals(2 * exchanges, app.get(HISTORY).size(), scenario);
            }
        }
    }

    @Test
    void missingKeyAndProviderFailureAfterWriteNeverReplayOrAppendFailedHistory() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            var keys = app.context.getBean(IApiKeyService.class);
            keys.save("");
            String withoutKey = messageId();
            JsonNode refused = app.chat(withoutKey, "food", 400);
            assertEquals(failed(false), app.outcome(withoutKey));
            keys.save("SYNTHETIC_NEW_KEY");
            // A failed message stays failed under its ID, also when it could run now.
            assertEquals(refused, app.chat(withoutKey, "food", 400));
            assertEquals(0, app.gate.foodCalls.get());
            String savedThenFailed = messageId();
            JsonNode error = app.chat(savedThenFailed, "food_then_failure", 500);
            assertEquals(failed(true), app.outcome(savedThenFailed));
            // The same request once more starts no run that would save the food a second time.
            assertEquals(error, app.chat(savedThenFailed, "food_then_failure", 500));
            assertEquals(1, app.get(FOOD_DATE).size());
            assertEquals(1, app.gate.foodCalls.get());
            assertTrue(app.get(HISTORY).isEmpty());
            app.chat("reply", 200);
            assertEquals(1, app.get(FOOD_DATE).size());
            assertEquals(2, app.get(HISTORY).size());
        }
    }

    @Test
    void historyWriteFailureKeepsCommittedFoodAndHistoryReadFailureKeepsLegacyRecovery() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            Path history = workspace.resolve("chat-history.json");
            Files.createDirectory(history); // Real filesystem failure, not a mocked append exception.
            String id = messageId();
            app.chat(id, "food", 500);
            // The run completed and saved its food. Only its exchange could not be saved.
            assertEquals(failed(true), app.outcome(id));
            assertEquals(1, app.gate.foodCalls.get());
            assertEquals(1, app.get(FOOD_DATE).size());
            Files.delete(history);
            Files.writeString(history, "invalid history JSON");
            // The existing history service deliberately recovers unreadable JSON as empty history.
            assertEquals(0, reply(app.chat("reply", 200)).path("historySize").asInt());
            assertEquals(2, app.get(HISTORY).size());
            assertEquals(1, app.gate.foodCalls.get());
        }
    }

    @ParameterizedTest
    @CsvSource({"before_write,time.current,0", "two_food,food.insert_all,1"})
    void workerDeathBeforeWriteOrAfterCommitDoesNotReplay(String scenario, String barrier, int records) throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            app.gate.pauseAfter(barrier);
            String id = messageId();
            var response = app.chatAsync(id, scenario);
            assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));
            assertEquals(records, app.get(FOOD_DATE).size());
            long pid = app.worker.pid();
            ProcessHandle.of(pid).orElseThrow().destroyForcibly();
            body(response.get(10, TimeUnit.SECONDS), 500);
            // The worker was lost under a read in one case, and under a write in the other.
            assertEquals(failed(records == 1), app.outcome(id));
            await(() -> !ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false));
            app.gate.release.countDown();
            assertTrue(app.gate.returned.await(5, TimeUnit.SECONDS));
            restartAfterSettlement(app);
            assertEquals(0, reply(app.chat("reply", 200)).path("historySize").asInt());
            assertEquals(records, app.get(FOOD_DATE).size());
            assertEquals(records, app.gate.foodCalls.get());
            assertEquals(2, app.get(HISTORY).size());
        }
    }

    @Test
    void concurrentHttpRequestsUseOrderedHistoryWithoutCrossRequestResults() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            app.gate.pauseAfter("food.insert_all");
            var first = app.chatAsync("food");
            assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));
            var second = app.chatAsync("reply");
            var lane = app.context.getBean(ConversationLane.class);
            await(() -> lane.queuedRequests() == 1);
            assertFalse(second.isDone());
            app.gate.release.countDown();
            assertEquals(0, reply(body(first.get(10, TimeUnit.SECONDS), 200)).path("historySize").asInt());
            assertEquals(2, reply(body(second.get(10, TimeUnit.SECONDS), 200)).path("historySize").asInt());
            JsonNode history = app.get(HISTORY);
            assertEquals(4, history.size());
            assertEquals("food", history.get(0).path("content").asText());
            assertEquals("reply", history.get(2).path("content").asText());
            assertEquals(1, app.gate.foodCalls.get());
        }
    }

    /**
     * What the frontend relies on when a chat is cut off, for example by a phone that put the page
     * to sleep: nobody waits for the answer any more, and the run still finishes and is saved. A
     * history read made meanwhile waits for the run and returns the finished exchange.
     */
    @Test
    void runWhoseClientDroppedTheRequestFinishesAndAWaitingHistoryReadReturnsIt() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            app.gate.pauseAfter("food.insert_all");
            try (var phone = app.chatOnSocket("food")) {
                assertTrue(phone.isConnected());
                assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));
            }
            var history = app.getAsync(HISTORY);
            var lane = app.context.getBean(ConversationLane.class);
            await(() -> lane.queuedRequests() == 1);
            assertFalse(history.isDone());
            app.gate.release.countDown();
            JsonNode saved = body(history.get(10, TimeUnit.SECONDS), 200);
            assertEquals(2, saved.size());
            assertEquals("food", saved.get(0).path("content").asText());
            assertEquals("assistant", saved.get(1).path("role").asText());
            assertEquals(1, app.get(FOOD_DATE).size());
            assertEquals(1, app.gate.foodCalls.get());
        }
    }

    /**
     * A browser can send a chat request a second time by itself when its connection breaks. The
     * message runs once, and the request that arrives again gets the answer of the first.
     */
    @Test
    void aChatRequestThatArrivesAgainAfterItsRunEndedStartsNoSecondRun() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            String id = messageId();
            JsonNode answer = app.chat(id, "food", 200);
            assertEquals(answer, app.chat(id, "food", 200));
            assertRanOnceAndSavedOneExchange(app);
        }
    }

    @Test
    void aChatRequestThatArrivesAgainWhileItsRunIsHeldStartsNoSecondRun() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            String id = messageId();
            app.gate.pauseAfter("food.insert_all");
            var first = app.chatAsync(id, "food");
            assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));
            var again = app.chatAsync(id, "food");
            await(() -> app.chatArrivals.get() == 2);
            assertFalse(again.isDone());
            app.gate.release.countDown();
            JsonNode answer = body(first.get(10, TimeUnit.SECONDS), 200);
            assertEquals(answer, body(again.get(10, TimeUnit.SECONDS), 200));
            assertRanOnceAndSavedOneExchange(app);
        }
    }

    /**
     * What a page asks after its chat request was cut off. The question waits for a run that is
     * still going and gives its answer. It starts no run, and it does not wait in the conversation
     * lane: a question about another message is answered while the lane is busy.
     */
    @Test
    void theQuestionAboutAMessageWaitsForItsRunAndAnotherIsAnsweredMeanwhile() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            String id = messageId();
            app.gate.pauseAfter("food.insert_all");
            var chat = app.chatAsync(id, "food");
            assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));
            var question = app.getAsync(outcomePath(id));
            await(() -> app.chatArrivals.get() == 2);
            assertFalse(question.isDone());
            JsonNode neverSent = app.outcome(messageId());
            assertEquals("unknown", neverSent.path("state").asText());
            assertTrue(neverSent.path("remembersForMs").isIntegralNumber(), neverSent.toString());
            assertEquals(2, neverSent.size());
            app.gate.release.countDown();
            JsonNode answer = body(chat.get(10, TimeUnit.SECONDS), 200);
            JsonNode told = body(question.get(10, TimeUnit.SECONDS), 200);
            assertEquals(JSON.createObjectNode().put("state", "answered").set("reply", answer.path("reply")), told);
            assertRanOnceAndSavedOneExchange(app);
        }
    }

    @Test
    void deadlineCancelsRemainingToolsAndLateCommitResultCannotContaminateNextRun() throws Exception {
        try (var app = new PersistenceTestApplication(workspace, "5s")) {
            app.gate.pauseAfter("food.insert_all");
            String timedOut = messageId();
            var response = app.chatAsync(timedOut, "two_food");
            assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));
            long pid = app.worker.pid();
            body(response.get(10, TimeUnit.SECONDS), 500);
            // The time limit ended the run under a write whose end is not known yet.
            assertEquals(failed(true), app.outcome(timedOut));
            assertEquals(1, app.get(FOOD_DATE).size());
            assertTrue(app.get(HISTORY).isEmpty());
            // A new HTTP request is rejected while the old operation has not settled. Its run
            // never started, so it saved nothing, whatever the run before it saved.
            String rejected = messageId();
            app.chat(rejected, "food", 500);
            assertEquals(failed(false), app.outcome(rejected));
            assertEquals(1, app.gate.foodCalls.get());
            app.gate.release.countDown();
            assertTrue(app.gate.returned.await(5, TimeUnit.SECONDS));
            await(() -> !ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false));
            restartAfterSettlement(app);
            assertEquals(0, reply(app.chat("reply", 200)).path("historySize").asInt());
            assertEquals(2, app.get(HISTORY).size());
            assertEquals(1, app.gate.foodCalls.get());
        }
    }

    @Test
    void shutdownDuringCommittedOperationStopsWorkerAndRemainingTools() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            app.gate.pauseAfter("food.insert_all");
            var response = app.chatAsync("two_food");
            assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));
            long pid = app.worker.pid();
            app.worker.close();
            body(response.get(10, TimeUnit.SECONDS), 500);
            await(() -> !ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false));
            app.gate.release.countDown();
            assertTrue(app.gate.returned.await(5, TimeUnit.SECONDS));
            assertEquals(1, app.get(FOOD_DATE).size());
            assertTrue(app.get(HISTORY).isEmpty());
            assertEquals(1, app.gate.foodCalls.get());
        }
    }

    @Test
    void settingsSavedOverHttpChooseTheProviderModelAndKeyForTheRealWorker() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            JsonNode openai = reply(app.chat("reply", 200));
            assertEquals("openai", openai.path("provider").asText());
            assertEquals("gpt-6-sol", openai.path("model").asText());

            app.http("PUT", "/api/llm/settings", """
                    {"activeProvider":"anthropic","models":{"openai":"gpt-6-sol",
                     "anthropic":"claude-haiku-5-5","deepseek":"deepseek-flash"}}""", 200);
            // The saved OpenAI key never substitutes for the missing Claude key.
            assertEquals("Claude API key is empty; chat is unavailable",
                    app.chat("reply", 400).path("error").asText());
            assertEquals(2, app.get(HISTORY).size());

            app.http("PUT", "/api/llm/keys/anthropic", "{\"apiKey\":\"SYNTHETIC_CLAUDE_KEY\"}", 200);
            JsonNode claude = reply(app.chat("reply", 200));
            assertEquals("anthropic", claude.path("provider").asText());
            assertEquals("claude-haiku-5-5", claude.path("model").asText());
            assertEquals(2, claude.path("historySize").asInt());
            assertEquals(4, app.get(HISTORY).size());
        }
    }

    @Test
    void aChatOfTheAppMakesNoNutritionCheckAndStillSavesItsFood() throws Exception {
        try (var app = new PersistenceTestApplication(workspace)) {
            JsonNode reply = reply(app.chat("food", 200));
            // The real worker reports how many nutrition checks its run asked the model for.
            assertTrue(reply.path("nutritionChecks").isInt());
            assertEquals(0, reply.path("nutritionChecks").asInt());
            assertEquals(1, app.get(FOOD_DATE).size());
        }
    }

    private static JsonNode reply(JsonNode response) throws Exception {
        assertEquals(1, response.size());
        return JSON.readTree(response.path("reply").asText());
    }

    /** What the backend tells about a message that failed. */
    private static JsonNode failed(boolean maySaved) {
        return JSON.createObjectNode().put("state", "failed").put("saved", maySaved);
    }

    /** One run of the "food" scenario: one call of the food service, one food record, one exchange. */
    private static void assertRanOnceAndSavedOneExchange(PersistenceTestApplication app) throws Exception {
        assertEquals(1, app.gate.foodCalls.get());
        assertEquals(1, app.get(FOOD_DATE).size());
        assertEquals(2, app.get(HISTORY).size());
    }

    private static JdbcTemplate jdbc(PersistenceTestApplication app) {
        return app.context.getBean("workoutJdbcTemplate", JdbcTemplate.class);
    }

    private static int count(JdbcTemplate jdbc) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM workout_record", Integer.class);
    }

    private static void restartAfterSettlement(PersistenceTestApplication app) throws Exception {
        await(() -> {
            try { app.worker.start(); return true; }
            catch (org.tyler.service.agent.protocol.ProtocolException pending) { return false; }
        });
    }
}
