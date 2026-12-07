package org.tyler.controller.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.tyler.exceptionHandler.GenericExceptionHandler;
import org.tyler.service.agent.ChatMessageOutcome;
import org.tyler.service.agent.IAgentService;
import org.tyler.service.agent.IChatMessageRuns;
import org.tyler.service.chatHistory.IChatHistoryService;
import org.tyler.validation.ChatRequestValidator;

import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AgentControllerTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String MESSAGE_ID = "0123456789abcdef0123456789abcdef";

    private MockMvc mockMvc;
    private IAgentService agentService;
    private IChatMessageRuns chatMessageRuns;

    @BeforeEach
    void setUp() {
        agentService = mock(IAgentService.class);
        chatMessageRuns = mock(IChatMessageRuns.class);
        var controller = new AgentController(agentService, mock(IChatHistoryService.class),
                new ChatRequestValidator(), chatMessageRuns);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GenericExceptionHandler())
                .build();
    }

    @Test
    void chatRunsTheMessageUnderItsIdAndReturnsTheReply() throws Exception {
        when(agentService.ask(MESSAGE_ID, "hello")).thenReturn("hi there");

        mockMvc.perform(post("/api/agent/chat")
                        .contentType("application/json")
                        .content("{\"messageId\":\"" + MESSAGE_ID + "\",\"message\":\"hello\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply").value("hi there"));
    }

    @Test
    void blankMessageIsRejected() throws Exception {
        mockMvc.perform(post("/api/agent/chat")
                        .contentType("application/json")
                        .content("{\"messageId\":\"" + MESSAGE_ID + "\",\"message\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("message must not be blank"));
        verifyNoInteractions(agentService);
    }

    @Test
    void aChatRequestWithoutAnIdIsRejectedWithTheNameOfTheFieldAndRunsNothing() throws Exception {
        mockMvc.perform(post("/api/agent/chat")
                        .contentType("application/json")
                        .content("{\"message\":\"hello\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("messageId must be 32 lowercase hexadecimal characters"));
        verifyNoInteractions(agentService);
    }

    static Stream<Arguments> outcomes() {
        return Stream.of(
                Arguments.of(new ChatMessageOutcome.Answered("hi there"), "{\"state\":\"answered\",\"reply\":\"hi there\"}"),
                Arguments.of(new ChatMessageOutcome.Failed(true), "{\"state\":\"failed\",\"saved\":true}"),
                Arguments.of(new ChatMessageOutcome.Failed(false), "{\"state\":\"failed\",\"saved\":false}"),
                Arguments.of(new ChatMessageOutcome.Unknown(1500), "{\"state\":\"unknown\",\"remembersForMs\":1500}"));
    }

    /** Each answer holds its state and the one field of that state, and nothing else. */
    @ParameterizedTest
    @MethodSource("outcomes")
    void tellsWhatBecameOfAMessage(ChatMessageOutcome outcome, String expected) throws Exception {
        when(chatMessageRuns.outcome(MESSAGE_ID)).thenReturn(outcome);

        String body = mockMvc.perform(get("/api/agent/chat/" + MESSAGE_ID))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        assertEquals(JSON.readTree(expected), JSON.readTree(body));
        verifyNoInteractions(agentService);
    }
}
