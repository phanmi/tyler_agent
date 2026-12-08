package org.tyler.service.agent.protocol;

/** Safe transport failure code. Raw frames, parser messages, and credentials are never retained. */
public final class ProtocolException extends RuntimeException {
    /**
     * The code of a request that was given up before it had its result: its thread was interrupted
     * while it waited, or the worker is being closed. Java also cancels a run under this code.
     */
    public static final String REQUEST_CANCELLED = "REQUEST_CANCELLED";

    private final String code;

    public ProtocolException(String code) {
        super(code);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
