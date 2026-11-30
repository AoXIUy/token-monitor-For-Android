package com.tokenmonitor.android;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public final class ProjectPagesVerifierChecks {
    private static String sha256Hex(String text) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(text.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder(64);
        for (byte b : digest) {
            hex.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        }
        return hex.toString();
    }

    public static void main(String[] args) throws Exception {
        int checks = 0;

        // 1. Multi-page rows with forward slashes, escaped quotes, nested "rows" key inside payload, and Unicode.
        String row0 = "[\"/workspace/app/alpha\",{\"label\":\"proj/α\",\"tokens\":1200,\"costUsd\":1.25,\"meta\":{\"rows\":[1,2]},\"note\":\"a \\\"quoted\\\" path\"}]";
        String row1 = "[\"/workspace/app/beta\",{\"label\":\"proj/β\",\"tokens\":800,\"costUsd\":0.0}]";
        String flatExpected = "[" + row0 + "," + row1 + "]";
        String expectedRev = sha256Hex(flatExpected);

        String page0 = "{\"revision\":\"" + expectedRev + "\",\"rows\":[" + row0 + "]}";
        String page1 = "{\"extra\":123,\"rows\":[" + row1 + "]}";

        String verified = ProjectPagesVerifier.assembleAndVerifyFlatRows(Arrays.asList(page0, page1), expectedRev);
        if (!flatExpected.equals(verified)) {
            throw new AssertionError("Expected verified flat rows to match exact UTF-8 byte sequence");
        }
        checks++;

        // 2. Single-page assembly
        String singleRow = "[\"proj-only\",{\"label\":\"Only/Proj\",\"tokens\":42}]";
        String singleFlat = "[" + singleRow + "]";
        String singleRev = sha256Hex(singleFlat);
        String singleVerified = ProjectPagesVerifier.assembleAndVerifyFlatRows(
                Collections.singletonList("{\"rows\":[" + singleRow + "]}"),
                singleRev);
        if (!singleFlat.equals(singleVerified)) {
            throw new AssertionError("Single-page assembly failed");
        }
        checks++;

        // 3. Rejects SHA-256 mismatch
        String wrongRev = sha256Hex("[[\"tampered\",{\"tokens\":1}]]");
        if (ProjectPagesVerifier.assembleAndVerifyFlatRows(Arrays.asList(page0, page1), wrongRev) != null) {
            throw new AssertionError("Mismatched revision hash must be rejected");
        }
        checks++;

        // 4. Rejects invalid revision strings
        if (ProjectPagesVerifier.isValidRevision("REV-123") || ProjectPagesVerifier.isValidRevision("a".repeat(63))) {
            throw new AssertionError("Invalid revision accepted");
        }
        checks++;

        // 5. Rejects empty rows page or missing rows field
        if (ProjectPagesVerifier.assembleAndVerifyFlatRows(Collections.singletonList("{\"rows\":[]}"), sha256Hex("[]")) != null) {
            throw new AssertionError("Empty page rows must be rejected");
        }
        if (ProjectPagesVerifier.extractRowsArraySlice("{\"nested\":{\"rows\":[1]}}") != null) {
            throw new AssertionError("Nested rows key must not match as top-level rows");
        }
        checks += 2;

        // 6. Rejects malformed JSON / > MAX_PAGES
        if (ProjectPagesVerifier.extractRowsArraySlice("{\"rows\":[unterminated") != null) {
            throw new AssertionError("Malformed JSON must be rejected");
        }
        List<String> tooManyPages = Collections.nCopies(ProjectPagesVerifier.MAX_PAGES + 1, "{\"rows\":[" + singleRow + "]}");
        if (ProjectPagesVerifier.assembleAndVerifyFlatRows(tooManyPages, singleRev) != null) {
            throw new AssertionError("Pages exceeding MAX_PAGES must be rejected");
        }
        checks += 2;

        System.out.println("ProjectPagesVerifierChecks passed (" + checks + " checks)");
    }
}
