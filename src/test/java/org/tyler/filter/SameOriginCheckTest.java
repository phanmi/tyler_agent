package org.tyler.filter;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Tests which requests count as started by a page of this server's own origin. */
class SameOriginCheckTest {

    private static final String FETCH_SITE = "Sec-Fetch-Site";
    private static final String HOST = "tyler.example";

    private static MockHttpServletRequest requestTo(String host) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/agent/chat");
        request.addHeader(HttpHeaders.HOST, host);
        return request;
    }

    @Test
    void theBrowsersOwnVerdictOfSameOriginPasses() {
        MockHttpServletRequest request = requestTo(HOST);
        request.addHeader(FETCH_SITE, "same-origin");

        assertTrue(SameOriginCheck.passes(request));
    }

    @ParameterizedTest
    @ValueSource(strings = {"cross-site", "same-site", "none", ""})
    void anyOtherVerdictOfTheBrowserIsRefused(String verdict) {
        MockHttpServletRequest request = requestTo(HOST);
        request.addHeader(FETCH_SITE, verdict);
        // Naming this server as the origin does not help: the browser's own verdict decides.
        request.addHeader(HttpHeaders.ORIGIN, "https://" + HOST);

        assertFalse(SameOriginCheck.passes(request));
    }

    @ParameterizedTest
    @CsvSource({
            "tyler.example, https://tyler.example",
            "tyler.example:8443, https://tyler.example:8443",
            "Tyler.Example, https://tyler.example"})
    void withoutAVerdictAnOriginThatNamesThisServerOverHttpsPasses(String host, String origin) {
        MockHttpServletRequest request = requestTo(host);
        request.addHeader(HttpHeaders.ORIGIN, origin);

        assertTrue(SameOriginCheck.passes(request));
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://evil.example", "null", "http://tyler.example", "https://tyler.example:8443",
            "https://tyler.example.evil.example", "https://evil.example/https://tyler.example"})
    void withoutAVerdictAnyOtherOriginIsRefused(String origin) {
        MockHttpServletRequest request = requestTo(HOST);
        request.addHeader(HttpHeaders.ORIGIN, origin);

        assertFalse(SameOriginCheck.passes(request));
    }

    @Test
    void anOriginIsRefusedWhenTheRequestNamesNoHostToCompareItWith() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/agent/chat");
        request.addHeader(HttpHeaders.ORIGIN, "https://null");

        assertFalse(SameOriginCheck.passes(request));
    }

    @Test
    void aRequestWithNeitherHeaderPasses() {
        assertTrue(SameOriginCheck.passes(requestTo(HOST)));
    }
}
