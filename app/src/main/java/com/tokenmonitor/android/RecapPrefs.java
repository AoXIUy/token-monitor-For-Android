package com.tokenmonitor.android;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;
import java.util.Iterator;

/** Local, non-sensitive yearly recap preferences (year-end invite status & lifetime year notes). */
final class RecapPrefs {
    private static final String PREFS = "recap-prefs";
    private static final String KEY = "prefs";
    private static final int MAX_SERIALIZED_LEN = 16384;
    private static final int MAX_SCOPE_KEYS = 32;
    private static final int MAX_YEARS_PER_SCOPE = 8;

    private RecapPrefs() { }

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String sanitizeYear(Object raw) {
        if (!(raw instanceof String)) return "";
        String clean = ((String) raw).trim();
        return clean.matches("20\\d{2}") ? clean : "";
    }

    private static boolean isForbiddenKey(String key) {
        return key == null || key.isEmpty() || "__proto__".equals(key)
                || "constructor".equals(key) || "prototype".equals(key);
    }

    private static JSONObject sanitizeYearNotes(JSONObject raw) throws Exception {
        JSONObject clean = new JSONObject();
        if (raw == null) return clean;
        Iterator<String> scopes = raw.keys();
        while (scopes.hasNext() && clean.length() < MAX_SCOPE_KEYS) {
            String scopeKey = scopes.next();
            if (isForbiddenKey(scopeKey) || scopeKey.length() > 160) continue;
            JSONObject scopeObj = raw.optJSONObject(scopeKey);
            if (scopeObj == null) continue;
            JSONObject cleanScope = new JSONObject();
            Iterator<String> years = scopeObj.keys();
            while (years.hasNext() && cleanScope.length() < MAX_YEARS_PER_SCOPE) {
                String yearKey = sanitizeYear(years.next());
                if (yearKey.isEmpty()) continue;
                JSONObject note = scopeObj.optJSONObject(yearKey);
                if (note == null) continue;
                String lastDay = note.optString("lastDay", "").trim();
                if (!lastDay.matches("\\d{4}-\\d{2}-\\d{2}")) continue;
                int maxConcurrent = Math.max(0, Math.min(100_000, note.optInt("maxConcurrent", 0)));
                double longestMs = note.optDouble("longestMs", 0.0);
                if (!Double.isFinite(longestMs) || longestMs < 0) longestMs = 0.0;
                cleanScope.put(yearKey, new JSONObject()
                        .put("lastDay", lastDay)
                        .put("maxConcurrent", maxConcurrent)
                        .put("longestMs", longestMs));
            }
            if (cleanScope.length() > 0) clean.put(scopeKey, cleanScope);
        }
        return clean;
    }

    static JSONObject sanitize(JSONObject parsed) throws Exception {
        return new JSONObject()
                .put("seenYear", parsed == null ? "" : sanitizeYear(parsed.opt("seenYear")))
                .put("laterYear", parsed == null ? "" : sanitizeYear(parsed.opt("laterYear")))
                .put("yearNotes", sanitizeYearNotes(parsed == null ? null : parsed.optJSONObject("yearNotes")));
    }

    static JSONObject load(Context context) {
        String raw = preferences(context).getString(KEY, "");
        if (raw == null || raw.isEmpty()) {
            try { return sanitize(null); } catch (Exception ignored) { return new JSONObject(); }
        }
        try { return sanitize(new JSONObject(raw)); }
        catch (Exception ignored) {
            try { return sanitize(null); } catch (Exception err) { return new JSONObject(); }
        }
    }

    static boolean save(Context context, String serialized) {
        if (serialized == null || serialized.length() > MAX_SERIALIZED_LEN) return false;
        try {
            JSONObject clean = sanitize(new JSONObject(serialized));
            preferences(context).edit().putString(KEY, clean.toString()).apply();
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}
