package org.tyler.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.tyler.controller.agent.AgentController;
import org.tyler.service.agent.IAgentService;
import org.tyler.service.agent.IChatMessageRuns;
import org.tyler.validation.ChatRequestValidator;
import org.tyler.service.agent.python.CoordinatedChatHistoryService;
import org.tyler.service.agent.python.PythonAgentService;
import org.tyler.service.agent.python.PythonWorker;
import org.tyler.service.agent.python.WorkerTestSupport;
import org.tyler.service.chatHistory.ChatHistoryService;
import org.tyler.service.chatHistory.IChatHistoryService;
import org.tyler.service.llm.ILlmKeyService;
import org.tyler.service.llm.ILlmSettingsService;
import org.tyler.service.agent.python.IOperationDispatcher;
import org.tyler.service.agent.bridge.ServiceOperationDispatcher;
import org.tyler.service.food.IFoodService;
import org.tyler.service.workout.IWorkoutPlanService;
import org.tyler.service.userInfo.IUserInfoService;
import org.tyler.filesandbox.IFileSandboxPath;
import org.tyler.filesandbox.IFileSandboxRead;
import org.tyler.filesandbox.IFileSandboxWrite;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PythonAgentConfigurationTest {
    private final ILlmKeyService keys = mock(ILlmKeyService.class);
    private final ILlmSettingsService llmSettings = mock(ILlmSettingsService.class);
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(PythonAgentConfiguration.class, AgentController.class, ChatRequestValidator.class)
            .withBean(ILlmKeyService.class, () -> keys)
            .withBean(ILlmSettingsService.class, () -> llmSettings)
            .withBean(IFoodService.class, () -> mock(IFoodService.class))
            .withBean(IWorkoutPlanService.class, () -> mock(IWorkoutPlanService.class))
            .withBean(IUserInfoService.class, () -> mock(IUserInfoService.class))
            .withBean(IFileSandboxRead.class, () -> mock(IFileSandboxRead.class))
            .withBean(IFileSandboxWrite.class, () -> mock(IFileSandboxWrite.class))
            .withBean(IFileSandboxPath.class, () -> path -> Path.of("workspace").toAbsolutePath().resolve(path).normalize())
            .withBean(ChatHistoryService.class, () -> mock(ChatHistoryService.class));

    @Test
    void defaultSelectionStartsPythonWithoutReadingKey() {
        runner.withPropertyValues(pythonProperties("complete")).run(context -> {
                    assertNull(context.getStartupFailure());
                    assertEquals(1, context.getBeansOfType(IAgentService.class).size());
                    assertInstanceOf(PythonAgentService.class, context.getBean(IAgentService.class));
                    // One memory of the chat messages: the service writes to what the controller reads.
                    assertEquals(1, context.getBeansOfType(IChatMessageRuns.class).size());
                    assertEquals(1, context.getBeansOfType(IOperationDispatcher.class).size());
                    assertTrue(context.getBean(PythonWorker.class).pid() > 0);
                    verifyNoInteractions(keys, llmSettings);
                });
    }

    @Test
    void workerStartupWaitsForHandshakeWithoutReadingKey() {
        runner.withPropertyValues(pythonProperties("complete")).run(context -> {
            assertNull(context.getStartupFailure());
            assertEquals(1, context.getBeansOfType(IAgentService.class).size());
            assertInstanceOf(PythonAgentService.class, context.getBean(IAgentService.class));
            assertInstanceOf(CoordinatedChatHistoryService.class, context.getBean(IChatHistoryService.class));
            assertTrue(context.getBean(PythonWorker.class).pid() > 0);
            assertEquals(1, context.getBeansOfType(IOperationDispatcher.class).size());
            var dispatcher = context.getBean(IOperationDispatcher.class);
            assertInstanceOf(ServiceOperationDispatcher.class, dispatcher);
            dispatcher.dispatch("file.write", WorkerTestSupport.fixture("file_write_request").path("payload").path("input"));
            verify(context.getBean(IFileSandboxWrite.class)).write(eq("notes/session.txt"), anyString());
            verifyNoInteractions(keys, llmSettings);
        });
    }

    @Test
    void protocolMismatchFailsStartupWithoutFallback() {
        runner.withPropertyValues(pythonProperties("mismatch")).run(context -> assertNotNull(context.getStartupFailure()));
    }

    private String[] pythonProperties(String mode) {
        List<String> result = new ArrayList<>();
        List<String> command = WorkerTestSupport.settings(mode).command();
        for (int index = 0; index < command.size(); index++) result.add("agent.python.command[" + index + "]=" + command.get(index));
        return result.toArray(String[]::new);
    }
}
