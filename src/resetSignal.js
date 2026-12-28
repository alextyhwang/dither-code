import { STORAGE_KEYS } from "./config.js";

export const RESET_SIGNAL_URLS = Object.freeze([
  "https://codex-resets.com/api/v1/status",
  "https://gpt-resets.com/api/v1/status",
  "https://claude-reset.com/api/v1/status",
]);
export const RESET_SIGNAL_MESSAGE = "t3plus/reset-signal";
export const RESET_SIGNAL_MIN_GAP = 15 * 60 * 1000;
const MAX_CHARS = 256 * 1024;
const GIVE_UP = 8 * 60 * 60 * 1000;
const MAX_AHEAD = 72 * 60 * 60 * 1000;
const AUTHORS = {
  codex: new Set(["thsottiaux"]),
  claude: new Set(["ClaudeDevs", "claudeai", "bcherny", "lydiahallie"]),
};
const TYPES = { codex: new Set(["regular", "full"]), claude: new Set(["full"]) };
const STATUSES = { codex: new Set(["scheduled", "pending"]), claude: new Set(["pending", "awaiting_confirmation"]) };
const POST = /^https:\/\/x\.com\/(?:thsottiaux|ClaudeDevs|claudeai|bcherny|lydiahallie)\/status\/\d{5,25}$/;

const date = (v) => typeof v === "string" && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null;

/** Strictly accept ids, times and links. Post text is deliberately ignored. */
export function validateReset(raw, kind, now = Date.now()) {
  const data = raw?.data;
  const made = date(raw?.meta?.generated_at);
  const value = data?.scheduled_reset;
  if (!data || made === null || Math.abs(now - made) > 30 * 60 * 1000 || (value !== null && typeof value !== "object")) return null;
  if (!value) return null;
  const url = value.source?.url || value.tweet_url;
  const author = value.source?.author || value.author;
  const at = date(value.scheduled_for);
  if (!POST.test(url || "") || !AUTHORS[kind]?.has(author) || !TYPES[kind]?.has(value.reset_type) || !STATUSES[kind]?.has(value.status) || at === null || at <= now - GIVE_UP || at > now + MAX_AHEAD) return null;
  return { at: new Date(at).toISOString(), predictedAt: new Date(at + 30 * 60 * 1000).toISOString(), url, source: kind === "claude" ? "claude-reset.com" : "codex-resets.com" };
}

export function landedReset(before, ends, now = Date.now()) {
  const ids = Object.keys(before || {}).filter((id) => Number.isFinite(ends?.[id]));
  const moved = ids.filter((id) => ends[id] - before[id] >= 12 * 60 * 60 * 1000);
  return ids.length > 0 && moved.length * 3 >= ids.length * 2;
}

export function weeklyEnds(accounts) {
  return Object.fromEntries((accounts || []).flatMap((account) => {
    const window = (account.windows || []).find((item) => item.kind === "weekly" || (item.durationMins >= 1440 && item.durationMins <= 20160));
    const end = Date.parse(window?.resetsAt || "");
    return account.id && Number.isFinite(end) ? [[account.id, end]] : [];
  }));
}

export async function fetchResetSignal(kind, fetchImpl = fetch, now = Date.now()) {
  const urls = kind === "claude" ? [RESET_SIGNAL_URLS[2]] : RESET_SIGNAL_URLS.slice(0, 2);
  for (const url of urls) {
    try {
      const response = await fetchImpl(url, { credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
      const text = await response.text();
      if (!response.ok || text.length > MAX_CHARS) continue;
      const value = validateReset(JSON.parse(text), kind, now);
      if (value) return value;
      if (JSON.parse(text)?.data?.scheduled_reset === null) return null;
    } catch { /* try the next fixed tracker */ }
  }
  return null;
}

export function requestResetSignal(kind, runtime = globalThis.chrome?.runtime) {
  if (!runtime?.sendMessage || !["codex", "claude"].includes(kind)) return Promise.resolve(null);
  return Promise.resolve(runtime.sendMessage({ type: RESET_SIGNAL_MESSAGE, kind })).then((reply) => reply?.ok ? reply.reset ?? null : null).catch(() => null);
}

export function createResetSignalController({ area, runtime = globalThis.chrome?.runtime, now = () => Date.now() } = {}) {
  const key = STORAGE_KEYS.resetSignal;
  let pending = null;
  return {
    async request() {
      if (pending) return pending;
      const saved = (await area?.get?.(key))?.[key];
      if (saved?.askedAt && now() - saved.askedAt < RESET_SIGNAL_MIN_GAP) return saved.resets || {};
      pending = (async () => {
        const resets = {};
        for (const kind of ["codex", "claude"]) {
          const reset = await requestResetSignal(kind, runtime);
          if (reset) resets[kind] = reset;
        }
        await area?.set?.({ [key]: { askedAt: now(), resets } });
        return resets;
      })().finally(() => { pending = null; });
      return pending;
    },
  };
}
