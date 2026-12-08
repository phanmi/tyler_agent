package org.tyler.service.agent.python;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.tyler.exceptionHandler.exception.WorkspacePathException;
import org.tyler.filter.ApiAccessTokenFilter;
import org.tyler.service.agent.bridge.ProtectedWorkspaceFiles;

import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrowsExactly;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.tyler.service.agent.python.PersistenceTestApplication.chatBody;
import static org.tyler.service.agent.python.WorkerTestSupport.messageId;

/**
 * Signing out on the server, over HTTP with the real application and the real worker.
 *
 * <p>The test plays the browser. A browser keeps the cookie that the last answer set and sends
 * it with every request. Here each request names the cookie that it sends, so a test can send
 * what the browser held before a sign-out and what an answer gave it afterwards.
 */
class SignOutIntegrationTest {

    private static final String TOKEN = "0123456789abcdef".repeat(4);
    private static final String SESSION = "/api/session";
    private static final String CHAT = "/api/agent/chat";
    private static final String HISTORY = "/api/agent/history";
    private static final String SET_COOKIE = "Set-Cookie";
    private static final String DROPS_THE_COOKIE = "Max-Age=0";

    @TempDir Path workspace;

    /** A backend that requires the token, as the server's does. A second one on the workspace is a restart. */
    private PersistenceTestApplication start() {
        return new PersistenceTestApplication(workspace, "30s", "--agent.access-token=" + TOKEN);
    }

    /** Signs a browser in with the token, and returns the cookie that it then holds. */
    private static String signIn(PersistenceTestApplication app) throws Exception {
        return signInWith(app, ApiAccessTokenFilter.HEADER, TOKEN);
    }

    private static String signInWith(PersistenceTestApplication app, String... headers) throws Exception {
        HttpResponse<String> answer = app.send("POST", SESSION, null, headers);
        assertEquals(204, answer.statusCode(), answer.body());
        return cookieSetBy(answer);
    }

    /** The cookie that a browser holds once this answer has arrived, as it sends it back. */
    private static String cookieSetBy(HttpResponse<String> answer) {
        String setCookie = answer.headers().firstValue(SET_COOKIE).orElseThrow();
        assertFalse(setCookie.contains(DROPS_THE_COOKIE), setCookie);
        return setCookie.substring(0, setCookie.indexOf(';'));
    }

    /** The headers of a request that a page of the server's own origin sends while the browser holds this cookie. */
    private static String[] fromThePageWith(String cookie) {
        return new String[] {"Cookie", cookie, "Sec-Fetch-Site", "same-origin"};
    }

    private static HttpResponse<String> readHistory(PersistenceTestApplication app, String cookie) throws Exception {
        return app.send("GET", HISTORY, null, fromThePageWith(cookie));
    }

    private static void signOut(PersistenceTestApplication app, String cookie) throws Exception {
        HttpResponse<String> answer = app.send("DELETE", SESSION, null, fromThePageWith(cookie));
        assertEquals(204, answer.statusCode(), answer.body());
        assertTrue(answer.headers().firstValue(SET_COOKIE).orElseThrow().contains(DROPS_THE_COOKIE));
    }

    /** The filter's refusal, which sends the page to the token screen. It sets no cookie. */
    private static void assertRefused(HttpResponse<String> answer) {
        assertEquals(401, answer.statusCode(), answer.body());
        assertEquals(ApiAccessTokenFilter.CHALLENGE, answer.headers().firstValue("WWW-Authenticate").orElseThrow());
        assertTrue(answer.headers().firstValue(SET_COOKIE).isEmpty());
    }

    /**
     * Another tab has a chat under way when the user signs out. The signing-out page cannot cancel
     * that request, and its answer arrives after the sign-out with the renewed cookie on it.
     */
    @Test
    void anAnswerThatArrivesAfterSigningOutGivesTheBrowserNothingThatTheServerAccepts() throws Exception {
        try (var app = start()) {
            String cookie = signIn(app);
            app.gate.pauseAfter("food.insert_all");
            var chatOfTheOtherTab = app.sendAsync("POST", CHAT, chatBody(messageId(), "food"), fromThePageWith(cookie));
            assertTrue(app.gate.entered.await(10, TimeUnit.SECONDS));

            signOut(app, cookie);
            app.gate.release.countDown();
            HttpResponse<String> lateAnswer = chatOfTheOtherTab.get(10, TimeUnit.SECONDS);

            // The chat was let in before the sign-out, so it is answered, and the browser holds a cookie again.
            assertEquals(200, lateAnswer.statusCode(), lateAnswer.body());
            String cookieFromTheLateAnswer = cookieSetBy(lateAnswer);
            assertRefused(readHistory(app, cookieFromTheLateAnswer));
            assertRefused(readHistory(app, cookie));
            // The token still signs the browser in, also while it holds the cookie that the server refuses.
            String newCookie = signInWith(app, ApiAccessTokenFilter.HEADER, TOKEN, "Cookie", cookieFromTheLateAnswer);
            assertEquals(200, readHistory(app, newCookie).statusCode());
        }
    }

    @Test
    void signingOneBrowserOutLeavesAnotherSignedInAlsoAfterARestart() throws Exception {
        String signedOut;
        String other;
        try (var app = start()) {
            signedOut = signIn(app);
            other = signIn(app);
            assertNotEquals(signedOut, other);

            signOut(app, signedOut);

            assertRefused(readHistory(app, signedOut));
            assertEquals(200, readHistory(app, other).statusCode());
        }
        // The backend stops and starts again on the same workspace, as it does for a deployment.
        try (var app = start()) {
            assertRefused(readHistory(app, signedOut));
            assertEquals(200, readHistory(app, other).statusCode());
        }
    }

    /** The service names the database as its own, and the real wiring is what makes the file tools refuse it. */
    @Test
    void theModelsFileToolsCannotReachTheSignOutDatabase() throws Exception {
        try (var app = start()) {
            ProtectedWorkspaceFiles files = app.context.getBean(ProtectedWorkspaceFiles.class);

            assertThrowsExactly(WorkspacePathException.class, () -> files.requireUnprotected("sign-out.sqlite"));
        }
    }
}
