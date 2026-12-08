package org.tyler.model.session;

import java.util.Optional;
import java.util.regex.Pattern;

/**
 * The ID of one sign-in of a browser.
 *
 * <p>Every signed-in browser carries the same access token, so the token cannot say which browser
 * a cookie belongs to. The ID can: each sign-in gets one of its own, and the cookie carries it
 * beside the token. The ID proves nothing by itself, so it is not a secret.
 *
 * <p>Its form is 32 lowercase hexadecimal characters, the form of the worker's session ID. This
 * record is the one place that knows the form: an ID that exists has it.
 */
public record SignInId(String value) {

    private static final Pattern FORMAT = Pattern.compile("[0-9a-f]{32}");

    public SignInId {
        if (!hasTheForm(value)) {
            throw new IllegalArgumentException("A sign-in ID must be 32 lowercase hexadecimal characters");
        }
    }

    /**
     * Reads an ID that came from outside, such as from a cookie. Returns empty for a missing text
     * and for a text of another form.
     */
    public static Optional<SignInId> parse(String text) {
        return hasTheForm(text) ? Optional.of(new SignInId(text)) : Optional.empty();
    }

    private static boolean hasTheForm(String text) {
        return text != null && FORMAT.matcher(text).matches();
    }
}
