package com.kyntus.detectaud.service;

/**
 * An outage of a component the scan depends on (AI service down / still loading / out of
 * disk, NAS connection lost), as opposed to a problem with one audio file.
 * The scan pauses and retries the same file instead of recording it as an error.
 */
public class ServiceDownException extends RuntimeException {

    /** "IA" or "NAS". */
    private final String component;

    public ServiceDownException(String component, String message, Throwable cause) {
        super(message, cause);
        this.component = component;
    }

    public String component() {
        return component;
    }
}
