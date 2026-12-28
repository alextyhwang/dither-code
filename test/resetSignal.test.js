import assert from "node:assert/strict";
import { test } from "node:test";
import { RESET_SIGNAL_URLS, fetchResetSignal, requestResetSignal, validateReset } from "../src/resetSignal.js";

const now = Date.parse("2026-12-28T20:00:00Z");
const post = "https://x.com/claudeai/status/2136595292728484104";
const answer = (kind = "claude", changes = {}) => ({
  meta: { generated_at: new Date(now).toISOString() },
  data: { scheduled_reset: { scheduled_for: "2026-12-29T00:00:00Z", reset_type: kind === "claude" ? "full" : "regular", status: kind === "claude" ? "pending" : "scheduled", tweet_url: post, author: kind === "claude" ? "claudeai" : "thsottiaux", ...changes } },
});

test("reset tracker validation accepts announced full resets and ignores untrusted fields", () => {
  assert.equal(validateReset(answer(), "claude", now).url, post);
  for (const changes of [{ reset_type: "banked" }, { reset_type: "partial" }, { author: "someone" }, { tweet_url: "javascript:bad" }, { scheduled_for: null }]) {
    assert.equal(validateReset(answer("claude", changes), "claude", now), null);
  }
  assert.equal(validateReset({ ...answer(), meta: { generated_at: "2020-01-01T00:00:00Z" } }, "claude", now), null);
});

test("the worker asks only the fixed tracker URLs and sends no page identity", async () => {
  const asked = [];
  await fetchResetSignal("claude", async (url, init) => {
    asked.push({ url, init });
    return { ok: true, text: async () => JSON.stringify(answer()) };
  }, now);
  assert.deepEqual(asked.map((x) => x.url), [RESET_SIGNAL_URLS[2]]);
  assert.equal(asked[0].init.credentials, "omit");
  assert.equal(asked[0].init.redirect, "error");
  const messages = [];
  await requestResetSignal("codex", { sendMessage: (message) => { messages.push(message); return { ok: true, reset: null }; } });
  assert.deepEqual(messages, [{ type: "t3plus/reset-signal", kind: "codex" }]);
});
