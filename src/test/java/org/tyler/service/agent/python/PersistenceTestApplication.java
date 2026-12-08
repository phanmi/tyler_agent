package org.tyler.service.agent.python;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.tyler.TylerAgentApplication;
import org.tyler.service.apiKey.IApiKeyService;

import java.io.IOException;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/** Real loopback HTTP application, isolated sandbox, and Python subprocess per test. */
final class PersistenceTestApplication implements AutoCloseable {
    static final ObjectMapper JSON = new ObjectMapper();
    final ConfigurableApplicationContext context;
    final PythonWorker worker;
    final IntegrationOperationGate gate;
    /** How many requests for the chat endpoints have reached the server, answered or not. */
    final AtomicInteger chatArrivals;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final String base;

    PersistenceTestApplication(Path workspace) { this(workspace, "30s"); }

    /** Starts the application with these arguments after its usual ones, such as an access token. */
    PersistenceTestApplication(Path workspace, String timeout, String... moreArguments) {
        var app = new SpringApplication(TylerAgentApplication.class, FaultConfiguration.class);
        app.setRegisterShutdownHook(false);
        context = app.run(Stream.concat(Stream.of("--agent.workspace-dir=" + workspace,
                "--server.address=127.0.0.1", "--server.port=0", "--spring.main.banner-mode=off",
                "--logging.level.root=ERROR", "--chat.max-messages=100",
                "--openai.key-file-path=apikey.txt", "--chat.history-file-path=chat-history.json",
                "--food.database-path=food-record.sqlite", "--workout.database-path=workout-record.sqlite",
                "--agent.python.command[0]=" + WorkerTestSupport.python(),
                "--agent.python.command[1]=" + Path.of("agent-python/tests/support/persistence_worker.py").toAbsolutePath(),
                "--agent.python.run-timeout=" + timeout, "--agent.python.operation-timeout=" + timeout),
                Stream.of(moreArguments)).toArray(String[]::new));
        worker = context.getBean(PythonWorker.class);
        gate = context.getBean(IntegrationOperationGate.class);
        chatArrivals = context.getBean(ChatArrivals.class).count;
        base ="http://127.0.0.1:" + context.getEnvironment().getProperty("local.server.port");
        context.getBean(IApiKeyService.class).save("SYNTHETIC_INTEGRATION_KEY");
        assertInstanceOf(PythonAgentService.class, context.getBean(org.tyler.service.agent.IAgentService.class));
        assertTrue(ProcessHandle.of(worker.pid()).orElseThrow().isAlive());
    }

    /** Sends the scenario as a new message, with an ID of its own. */
    CompletableFuture<HttpResponse<String>> chatAsync(String scenario) throws Exception {
        return chatAsync(WorkerTestSupport.messageId(), scenario);
    }

    /** Sends the scenario as the message with this ID. The same ID twice is one message that arrives twice. */
    CompletableFuture<HttpResponse<String>> chatAsync(String messageId, String scenario) throws Exception {
        return client.sendAsync(request("POST", "/api/agent/chat", chatBody(messageId, scenario)),
                HttpResponse.BodyHandlers.ofString());
    }

    JsonNode chat(String scenario, int status) throws Exception {
        return chat(WorkerTestSupport.messageId(), scenario, status);
    }

    JsonNode chat(String messageId, String scenario, int status) throws Exception {
        return body(chatAsync(messageId, scenario).get(20, TimeUnit.SECONDS), status);
    }

    /** What the backend says became of the message with this ID. */
    JsonNode outcome(String messageId) throws Exception { return get(outcomePath(messageId)); }

    static String outcomePath(String messageId) { return "/api/agent/chat/" + messageId; }

    static String chatBody(String messageId, String scenario) throws Exception {
        return JSON.writeValueAsString(java.util.Map.of("messageId", messageId, "message", scenario));
    }

    JsonNode http(String method, String path, String content, int status) throws Exception {
        return body(client.send(request(method, path, content), HttpResponse.BodyHandlers.ofString()), status);
    }

    JsonNode get(String path) throws Exception { return http("GET", path, null, 200); }

    /**
     * Sends a request with these headers, given as names and values in turn, and gives the answer
     * whatever its status. A test that plays a browser sends its cookie this way.
     */
    HttpResponse<String> send(String method, String path, String content, String... headers) throws Exception {
        return client.send(request(method, path, content, headers), HttpResponse.BodyHandlers.ofString());
    }

    CompletableFuture<HttpResponse<String>> sendAsync(String method, String path, String content, String... headers) {
        return client.sendAsync(request(method, path, content, headers), HttpResponse.BodyHandlers.ofString());
    }

    CompletableFuture<HttpResponse<String>> getAsync(String path) {
        return client.sendAsync(request("GET", path, null), HttpResponse.BodyHandlers.ofString());
    }

    /**
     * Sends a chat request on a bare socket and reads no answer. Closing the socket drops the
     * connection while the run is under way, as a phone does when it puts the page to sleep.
     */
    Socket chatOnSocket(String scenario) throws Exception {
        byte[] content = chatBody(WorkerTestSupport.messageId(), scenario).getBytes(StandardCharsets.UTF_8);
        URI address = URI.create(base);
        Socket socket = new Socket(address.getHost(), address.getPort());
        String head = "POST /api/agent/chat HTTP/1.1\r\nHost: " + address.getAuthority()
                + "\r\nContent-Type: application/json\r\nContent-Length: " + content.length + "\r\n\r\n";
        var out = socket.getOutputStream();
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.write(content);
        out.flush();
        return socket;
    }

    static JsonNode body(HttpResponse<String> response, int status) throws Exception {
        assertEquals(status, response.statusCode(), response.body());
        return response.body().isEmpty() ? JSON.nullNode() : JSON.readTree(response.body());
    }

    private HttpRequest request(String method, String path, String content, String... headers) {
        var request = HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(20))
                .header("Content-Type", "application/json")
                .method(method, content == null ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(content));
        for (int name = 0; name < headers.length; name += 2) request.header(headers[name], headers[name + 1]);
        return request.build();
    }

    @Override
    public void close() throws Exception {
        long pid = worker.pid();
        gate.release.countDown();
        try { context.close(); }
        finally {
            client.close();
            try { WorkerTestSupport.await(() -> !ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false)); }
            finally { ProcessHandle.of(pid).filter(ProcessHandle::isAlive).ifPresent(ProcessHandle::destroyForcibly); }
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class FaultConfiguration {
        @Bean
        @Primary
        IntegrationOperationGate integrationOperationGate(@Qualifier("operationDispatcher") IOperationDispatcher delegate) {
            return new IntegrationOperationGate(delegate);
        }

        @Bean
        ChatArrivals chatArrivals() { return new ChatArrivals(); }
    }

    /**
     * Test-only count of the chat requests that have arrived. A request that waits for a held run
     * changes nothing that a test could see, so a test learns from this that it is there.
     */
    static final class ChatArrivals implements Filter {
        final AtomicInteger count = new AtomicInteger();

        @Override
        public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
                throws IOException, ServletException {
            if (((HttpServletRequest) request).getRequestURI().startsWith("/api/agent/chat")) count.incrementAndGet();
            chain.doFilter(request, response);
        }
    }
}
