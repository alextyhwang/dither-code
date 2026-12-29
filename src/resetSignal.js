import { STORAGE_KEYS } from "./config.js";

// Announced limit resets, for the pool graphs. OpenAI and Anthropic sometimes
// reset everyone's weekly limits early and say so ahead of time in a post.
// Three public trackers read those posts; the background worker asks them, at
// most every RESET_SIGNAL_MIN_GAP and only while a pool graph is on screen. The
// request names nothing about the person. Only an id, times and a link are
// used, never the text of a post. The same rules as the private build's
// server/reset_signal.py: a prediction is the announced time plus DELAY.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
export const RESET_SIGNAL_MESSAGE = "t3plus/reset-signal";
export const RESET_SIGNAL_MIN_GAP = 15 * MINUTE;
export const RESET_KINDS = Object.freeze(["codex", "claude"]);
const MAX_CHARS = 256 * 1024;
const DELAY = 30 * MINUTE;
/** A tracker's answer older than this is not trusted, whatever it says. */
const SOURCE_MAX_AGE = 30 * MINUTE;
const MAX_AHEAD = 72 * HOUR;
/** Resets have landed hours early: from here on the weekly limits before it are kept, to compare with. */
const EARLY = 4 * HOUR;
/** How long after its announced time a reset is still expected. */
const GIVE_UP = 8 * HOUR;
const MOVED = 12 * HOUR;

// "regular" and "full" are the trackers' words for everyone's weekly limits. A
// "banked" reset is a voucher each person uses later, and a "partial" one leaves limits out.
const SPECS = Object.freeze({
  codex: {
    sources: [["codex-resets.com", "https://codex-resets.com/api/v1/status"], ["gpt-resets.com", "https://gpt-resets.com/api/v1/status"]],
    authors: ["thsottiaux"], types: ["regular", "full"], statuses: ["scheduled", "pending"],
  },
  claude: {
    sources: [["claude-reset.com", "https://claude-reset.com/api/v1/status"]],
    authors: ["ClaudeDevs", "claudeai", "bcherny", "lydiahallie"], types: ["full"], statuses: ["scheduled", "pending", "awaiting_confirmation"],
  },
});
/** Every address this module can reach. */
export const RESET_SIGNAL_URLS = Object.freeze(RESET_KINDS.flatMap((kind) => SPECS[kind].sources.map(([, url]) => url)));

const date = (value) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null);

/** The announced reset in a tracker's answer, or null. Throws when the answer is unusable or out of date. */
export function readAnswer(raw, kind, source, now) {
  const spec = SPECS[kind];
  const data = raw?.data;
  const made = date(raw?.meta?.generated_at);
  if (!data || typeof data !== "object" || !("scheduled_reset" in data) || made === null || Math.abs(now - made) > SOURCE_MAX_AGE) throw new Error("unusable or out-of-date answer");
  const value = data.scheduled_reset;
  if (!value || typeof value !== "object") return null;
  const from = value.source && typeof value.source === "object" ? value.source : {};
  const post = /^https:\/\/x\.com\/(\w{1,15})\/status\/(\d{5,25})$/.exec(String(from.url || value.tweet_url || ""));
  const at = date(value.scheduled_for);
  if (!post || !spec.authors.includes(post[1]) || !spec.authors.includes(from.author || value.author) || at === null
    || !spec.types.includes(value.reset_type) || !spec.statuses.includes(value.status) || at <= now - GIVE_UP || at > now + MAX_AHEAD) return null;
  return { id: post[2], at, url: post[0], source };
}

/** Asks a kind's trackers in turn: { ok: true, reset } from the first usable answer, else { ok: false }. */
export async function fetchResetSignal(kind, fetchImpl = fetch, now = Date.now()) {
  for (const [name, url] of SPECS[kind].sources) {
    try {
      const response = await fetchImpl(url, { credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) continue;
      const text = await response.text();
      if (text.length <= MAX_CHARS) return { ok: true, reset: readAnswer(JSON.parse(text), kind, name, now) };
    } catch { /* the next tracker, or none */ }
  }
  return { ok: false };
}

/** { account id: when its weekly limit ends }. */
export function weeklyEnds(accounts) {
  return Object.fromEntries((accounts ?? []).flatMap((account) => {
    const end = date(account.windows?.find((w) => w.kind === "weekly")?.resetsAt);
    return account.id && end !== null ? [[account.id, end]] : [];
  }));
}

/** Whether most accounts (two thirds) started a new week since `before`. */
export function hasLanded(before, ends) {
  const known = Object.keys(before ?? {}).filter((id) => id in ends);
  const moved = known.filter((id) => ends[id] - before[id] >= MOVED);
  return known.length > 0 && moved.length * 3 >= known.length * 2;
}

/**
 * The state of one kind's announced reset after a tracker's answer, a new
 * reading of the limits, or both: { reset, before, landed }.
 * @param {{ ok: boolean, reset?: object | null } | null} answer  null: the trackers were not asked
 * @param {Record<string, number> | null} ends  weekly ends just read; null: the limits were not read
 */
export function trackReset(state, answer, ends, now) {
  let { reset = null, before = null, landed = null } = state ?? {};
  if (answer?.ok) {
    if (answer.reset) {
      if (reset?.id !== answer.reset.id) { before = null; landed = landed === answer.reset.id ? landed : null; }
      reset = answer.reset;
    } else if (reset && now < reset.at) reset = null; // Called off. Once due, only the limits or time end it.
  }
  if (reset && now >= reset.at + GIVE_UP) reset = null;
  if (reset && landed !== reset.id && ends && Object.keys(ends).length) {
    if (now < reset.at - EARLY || !before) before = ends;
    else if (hasLanded(before, ends)) landed = reset.id;
  }
  return { reset, before, landed };
}

/** What the graphs draw (homeData.js cleanReset), or null when nothing is expected. */
export function expectedSignal(state) {
  const reset = state?.reset;
  if (!reset || state.landed === reset.id) return null;
  return { at: new Date(reset.at).toISOString(), predictedAt: new Date(reset.at + DELAY).toISOString(), url: reset.url, source: reset.source };
}

const signalState = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : null;
const signalId = (value) => typeof value === "string" && value.length <= 64 ? value : null;
const signalTime = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;

const cleanStoredState = (value) => {
  const state = signalState(value);
  if (!state) return null;
  const raw = signalState(state.reset);
  const reset = raw && signalId(raw.id) && signalTime(raw.at) !== null && /^https:\/\/x\.com\/\w{1,15}\/status\/\d{5,25}$/.test(raw.url) && typeof raw.source === "string" && raw.source.length <= 40
    ? { id: raw.id, at: raw.at, url: raw.url, source: raw.source }
    : null;
  const before = signalState(state.before)
    ? Object.fromEntries(Object.entries(state.before).flatMap(([id, value]) => signalId(id) && signalTime(value) !== null ? [[id, value]] : []))
    : null;
  const landed = state.landed === null || state.landed === undefined ? null : signalId(state.landed);
  if (raw && !reset) return null;
  if (state.landed !== null && state.landed !== undefined && !landed) return null;
  return { reset, before, landed };
};

/** The two tracker states stored alongside the shared request timestamp. */
export function readSignalStates(value) {
  const states = signalState(value?.states);
  return Object.fromEntries(RESET_KINDS.flatMap((kind) => {
    const state = cleanStoredState(states?.[kind]);
    return state ? [[kind, state]] : [];
  }));
}

const accountsFor = (feed, kind) => kind === "codex" ? feed?.codex?.accounts : feed?.claude;
const stateJson = (value) => JSON.stringify(value ?? null);
const parsedSignal = (value) => value && {
  ...value,
  at: Date.parse(value.at),
  predictedAt: Date.parse(value.predictedAt),
};

/**
 * Applies tracker state to a parsed home feed. The state is kept separately
 * from a configured feed because that feed is a read-only published file.
 * Passing answers records fresh tracker responses. Passing no answers still
 * advances an existing announcement against the latest account reset times,
 * so a reset that landed is removed on the next feed poll.
 */
export function applyResetSignals(feed, stored, answers = null, now = Date.now()) {
  if (!feed) return { feed, states: readSignalStates(stored), changed: false };
  const previous = readSignalStates(stored);
  const nextStates = { ...previous };
  const nextFeed = { ...feed };
  let changed = false;
  for (const kind of RESET_KINDS) {
    const hasAnswer = Boolean(answers && Object.hasOwn(answers, kind));
    const oldState = previous[kind] ?? null;
    if (!oldState && !(hasAnswer && answers[kind]?.ok && answers[kind]?.reset)) continue;
    const next = trackReset(oldState, hasAnswer ? answers[kind] : null, weeklyEnds(accountsFor(feed, kind) ?? []), now);
    if (stateJson(next) !== stateJson(oldState)) changed = true;
    nextStates[kind] = next;
    const signal = expectedSignal(next);
    const existing = feed[`${kind}Reset`];
    // A configured feed may announce its own reset. Keep it when a local
    // tracker state has already landed or expired, unless it is the same post
    // that the local state just retired.
    nextFeed[`${kind}Reset`] = parsedSignal(signal) || (existing && (!next.reset || existing.url !== next.reset.url) ? existing : null);
  }
  return { feed: nextFeed, states: nextStates, changed };
}

/**
 * Asks through the background worker, once per RESET_SIGNAL_MIN_GAP for all
 * tabs together, also after a failure.
 */
export function createResetSignal({ area, runtime, now = () => Date.now() }) {
  const key = STORAGE_KEYS.resetSignal;
  let asking = false;
  return {
    /** { [kind]: answer } for these kinds, or null when it is too soon to ask. */
    async ask(kinds) {
      if (asking || !kinds.length) return null;
      asking = true;
      try {
        const askedAt = (await area.get(key))?.[key]?.askedAt ?? 0;
        if (now() - askedAt >= 0 && now() - askedAt < RESET_SIGNAL_MIN_GAP) return null;
        const current = (await area.get(key))?.[key];
        await area.set({ [key]: { ...(current && typeof current === "object" ? current : {}), askedAt: now() } });
        const answers = await Promise.all(kinds.map(async (kind) => {
          const answer = await Promise.resolve(runtime.sendMessage({ type: RESET_SIGNAL_MESSAGE, kind })).catch(() => null);
          return [kind, answer?.ok ? answer : { ok: false }];
        }));
        return Object.fromEntries(answers);
      } finally { asking = false; }
    },
  };
}
