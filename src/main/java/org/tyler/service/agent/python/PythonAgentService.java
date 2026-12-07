package org.tyler.service.agent.python;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.tyler.exceptionHandler.exception.ApiKeyMissingException;
import org.tyler.model.llm.LlmProvider;
import org.tyler.model.llm.LlmSettings;
import org.tyler.service.agent.IAgentService;
import org.tyler.service.agent.IChatMessageRuns;
import org.tyler.service.chatHistory.IChatHistoryService;
import org.tyler.service.llm.ILlmKeyService;
import org.tyler.service.llm.ILlmSettingsService;

/**
 * Java owns request snapshots and durable history; Python owns all model/tool orchestration.
 * A message runs once for each ID that its client made, and {@link IChatMessageRuns} keeps what
 * became of it.
 */
public final class PythonAgentService implements IAgentService {
    /**
     * Whether recordFood asks the model to check each food's nutrition values before saving.
     * The app keeps this check off in every chat, and no setting turns it on. The check stays
     * in the worker, and the run contract still requires the value, so the eval harness can
     * measure the check. "Food verification" in docs/architecture/AGENT_OPERATIONS.md gives the reason.
     */
    private static final boolean CHECK_NUTRITION = false;

    private final PythonWorker worker;
    private final ConversationLane lane;
    private final ILlmSettingsService llmSettings;
    private final ILlmKeyService keys;
    private final IChatHistoryService history;
    private final PythonAgentSettings settings;
    private final IChatMessageRuns runs;

    public PythonAgentService(PythonWorker worker, ConversationLane lane, ILlmSettingsService llmSettings,
                              ILlmKeyService keys, IChatHistoryService history, PythonAgentSettings settings,
                              IChatMessageRuns runs) {
        this.worker = worker;
        this.lane = lane;
        this.llmSettings = llmSettings;
        this.keys = keys;
        this.history = history;
        this.settings = settings;
        this.runs = runs;
    }

    /**
     * The ID is looked up before the conversation lane. A request that arrives again therefore
     * takes no place in the lane's queue, and is not refused while its first request still runs.
     */
    @Override
    public String ask(String messageId, String message) {
        return runs.runOnce(messageId, () -> lane.call(() -> askOnLane(messageId, message)));
    }

    private String askOnLane(String messageId, String message) {
        // Everything that fails while the payload is made fails before the run, and saved nothing.
        ObjectNode payload = runPayload(message);
        try {
            return runAndSaveExchange(message, payload);
        } catch (RuntimeException failure) {
            // Asked here, on the lane's thread. Once the lane takes the next message, the worker
            // answers for that message's run.
            if (worker.latestRunMayHaveSaved()) {
                runs.noteMayHaveSaved(messageId);
            }
            throw failure;
        }
    }

    private ObjectNode runPayload(String message) {
        // Snapshot the provider, model, and key only when dequeued, so Settings changes made
        // while a request waits apply to it. An unreadable settings file fails here, before
        // the worker or history is touched.
        LlmSettings selected = llmSettings.get();
        LlmProvider provider = selected.activeProvider();
        String key = keys.get(provider);
        if (key == null || key.isBlank()) {
            // Only the active provider's key is used; another provider's key never substitutes.
            throw new ApiKeyMissingException(provider.displayName() + " API key is empty; chat is unavailable");
        }
        ObjectNode payload = JsonNodeFactory.instance.objectNode().put("message", message)
                .put("provider", provider.id()).put("model", selected.model(provider)).put("apiKey", key)
                .put("maxToolRounds", 5)
                .put("timeoutMs", settings.runTimeout().toMillis())
                .put("operationTimeoutMs", settings.operationTimeout().toMillis())
                .put("checkNutrition", CHECK_NUTRITION);
        var messages = payload.putArray("history");
        // The shared history service applies chat.max-messages (default 20) and removes
        // leading assistant messages. Reuse that configured bound for both agent paths.
        for (var item : history.get()) messages.addObject().put("role", item.role()).put("content", item.content());
        return payload;
    }

    private String runAndSaveExchange(String message, ObjectNode payload) {
        String reply;
        try { reply = worker.execute(payload); }
        finally { payload.remove("apiKey"); payload.remove("history"); }
        boolean saved = false;
        try {
            history.appendExchange(message, reply);
            saved = true;
            return reply;
        } finally {
            worker.historySettled(saved);
        }
    }
}
