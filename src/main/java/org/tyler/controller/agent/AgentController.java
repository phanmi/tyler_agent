package org.tyler.controller.agent;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.tyler.model.chat.ChatMessage;
import org.tyler.service.agent.IAgentService;
import org.tyler.service.agent.IChatMessageRuns;
import org.tyler.service.chatHistory.IChatHistoryService;
import org.tyler.validation.IValidator;

import java.util.List;

@RestController
@RequestMapping("/api/agent")
public class AgentController implements IAgentController {

    private static final Logger log = LoggerFactory.getLogger(AgentController.class);

    private final IAgentService agentService;
    private final IChatHistoryService chatHistoryService;
    private final IValidator<ChatRequest> chatRequestValidator;
    private final IChatMessageRuns chatMessageRuns;

    public AgentController(IAgentService agentService, IChatHistoryService chatHistoryService,
                           IValidator<ChatRequest> chatRequestValidator, IChatMessageRuns chatMessageRuns) {
        this.agentService = agentService;
        this.chatHistoryService = chatHistoryService;
        this.chatRequestValidator = chatRequestValidator;
        this.chatMessageRuns = chatMessageRuns;
    }

    @Override
    @PostMapping("/chat")
    public ChatResponse chat(@RequestBody ChatRequest request) {
        chatRequestValidator.validate(request);
        String message = request.message().trim();
        log.info("Received chat message {} with {} characters", request.messageId(), message.length());

        long start = System.currentTimeMillis();
        String reply = agentService.ask(request.messageId(), message);
        long elapsed = System.currentTimeMillis() - start;

        log.info("Chat message {} answered: reply length {} characters, elapsed {} ms",
                request.messageId(), reply.length(), elapsed);
        return new ChatResponse(reply);
    }

    @Override
    @GetMapping("/chat/{messageId}")
    public MessageOutcomeResponse messageOutcome(@PathVariable String messageId) {
        MessageOutcomeResponse outcome = MessageOutcomeResponse.of(chatMessageRuns.outcome(messageId));
        // The ID comes from the path as the client wrote it, so only the state is logged.
        log.info("Told what became of a chat message: {}", outcome.state());
        return outcome;
    }

    @Override
    @GetMapping("/history")
    public List<ChatMessage> history() {
        return chatHistoryService.get();
    }

    @Override
    @DeleteMapping("/history")
    public List<ChatMessage> clearHistory() {
        return chatHistoryService.clear();
    }
}
