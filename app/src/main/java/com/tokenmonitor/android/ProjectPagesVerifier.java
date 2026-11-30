package com.tokenmonitor.android;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Locale;

/**
 * Verifies paged GET /api/all-time-projects payloads in pure Java 17 without Android dependencies.
 * Extracts exact top-level "rows" JSON array slices verbatim so SHA-256 verification matches
 * Node's JSON.stringify(pages.flat()) byte-for-byte without org.json key reordering or escaping drift.
 */
final class ProjectPagesVerifier {
    static final int MAX_PAGES = 32;

    private ProjectPagesVerifier() { }

    static boolean isValidRevision(String revision) {
        return revision != null && revision.matches("[a-f0-9]{64}");
    }

    /** Extracts the raw `[...]` substring for the top-level `"rows"` field, or null if absent/malformed. */
    static String extractRowsArraySlice(String rawJson) {
        if (rawJson == null || rawJson.isEmpty()) return null;
        int len = rawJson.length();
        int i = skipWhitespace(rawJson, 0, len);
        if (i >= len || rawJson.charAt(i) != '{') return null;
        i++;

        while (i < len) {
            i = skipWhitespace(rawJson, i, len);
            if (i >= len) return null;
            char ch = rawJson.charAt(i);
            if (ch == '}') return null;
            if (ch == ',') {
                i++;
                continue;
            }
            if (ch != '"') return null;
            int[] keyEnd = scanJsonString(rawJson, i, len);
            if (keyEnd == null) return null;
            String key = unescapeSimpleKey(rawJson, i + 1, keyEnd[0] - 1);
            i = skipWhitespace(rawJson, keyEnd[0], len);
            if (i >= len || rawJson.charAt(i) != ':') return null;
            i = skipWhitespace(rawJson, i + 1, len);
            if (i >= len) return null;

            int valueEnd = scanJsonValueEnd(rawJson, i, len);
            if (valueEnd < 0) return null;
            if ("rows".equals(key)) {
                if (rawJson.charAt(i) != '[') return null;
                return rawJson.substring(i, valueEnd);
            }
            i = skipWhitespace(rawJson, valueEnd, len);
            if (i < len && rawJson.charAt(i) == ',') {
                i++;
            } else if (i < len && rawJson.charAt(i) == '}') {
                return null;
            } else {
                return null;
            }
        }
        return null;
    }

    /**
     * Assembles verified flat rows array from ordered page responses and confirms UTF-8 SHA-256
     * matches {@code expectedRevision}. Returns the flat JSON array text or null on any mismatch.
     */
    static String assembleAndVerifyFlatRows(List<String> rawPageResponses, String expectedRevision) {
        if (!isValidRevision(expectedRevision) || rawPageResponses == null
                || rawPageResponses.isEmpty() || rawPageResponses.size() > MAX_PAGES) {
            return null;
        }
        StringBuilder flat = new StringBuilder();
        flat.append('[');
        boolean first = true;
        for (String rawPage : rawPageResponses) {
            String slice = extractRowsArraySlice(rawPage);
            if (slice == null || slice.length() < 2) return null;
            String inner = slice.substring(1, slice.length() - 1).trim();
            if (inner.isEmpty()) return null;
            if (!first) flat.append(',');
            flat.append(inner);
            first = false;
        }
        flat.append(']');
        String assembled = flat.toString();
        String actualDigest = sha256Hex(assembled);
        return expectedRevision.equals(actualDigest) ? assembled : null;
    }

    private static String sha256Hex(String text) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(64);
            for (byte b : digest) {
                hex.append(String.format(Locale.ROOT, "%02x", b & 0xff));
            }
            return hex.toString();
        } catch (Exception error) {
            throw new IllegalStateException(error);
        }
    }

    private static int skipWhitespace(String s, int pos, int len) {
        while (pos < len) {
            char c = s.charAt(pos);
            if (c == ' ' || c == '\t' || c == '\r' || c == '\n') pos++;
            else break;
        }
        return pos;
    }

    private static String unescapeSimpleKey(String s, int start, int end) {
        for (int idx = start; idx < end; idx++) {
            if (s.charAt(idx) == '\\') return "";
        }
        return s.substring(start, end);
    }

    private static int[] scanJsonString(String s, int quoteStart, int len) {
        int i = quoteStart + 1;
        while (i < len) {
            char c = s.charAt(i++);
            if (c == '"') return new int[] { i };
            if (c == '\\') {
                if (i >= len) return null;
                char esc = s.charAt(i++);
                if (esc == 'u') {
                    if (i + 4 > len) return null;
                    i += 4;
                }
            } else if (c < 0x20) {
                return null;
            }
        }
        return null;
    }

    private static int scanJsonValueEnd(String s, int start, int len) {
        char first = s.charAt(start);
        if (first == '"') {
            int[] end = scanJsonString(s, start, len);
            return end == null ? -1 : end[0];
        }
        if (first == '{' || first == '[') {
            int depth = 0;
            int i = start;
            while (i < len) {
                char c = s.charAt(i);
                if (c == '"') {
                    int[] strEnd = scanJsonString(s, i, len);
                    if (strEnd == null) return -1;
                    i = strEnd[0];
                    continue;
                }
                if (c == '{' || c == '[') depth++;
                else if (c == '}' || c == ']') {
                    depth--;
                    if (depth == 0) return i + 1;
                    if (depth < 0) return -1;
                }
                i++;
            }
            return -1;
        }
        int i = start;
        while (i < len) {
            char c = s.charAt(i);
            if (c == ',' || c == '}' || c == ']' || c == ' ' || c == '\t' || c == '\r' || c == '\n') {
                break;
            }
            i++;
        }
        return i > start ? i : -1;
    }
}
