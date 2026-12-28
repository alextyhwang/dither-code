// Routine groups (docs/assistant-group.md, "Routine groups"). The Routines
// section draws routines that belong together side by side, like pinned
// chats: each group under its name, its routines as tiles (the routine's face
// and a short name) in a grid every group shares. A routine joins the group
// of its T3 project, unless its name starts with one of the owner's group
// names (Settings > dither-code > Routine groups, settings.routines.groupRules), which
// make a group of their own across projects: "Reports" takes "Reports · Daily
// sales" and "Reports · Weekly" out of their projects' groups.
// Pure: nothing here touches the DOM.

/** Characters that end a group name at the start of a routine name. */
const BOUNDARY = /[\s·•:|/(\-–—]/;
/** What separates a group name from the rest of a routine name. */
const LEADING_SEPARATORS = /^[\s·•:|\-–—]+/;

export const ROUTINE_GROUP_LIMITS = Object.freeze({ maxRules: 24, maxRuleChars: 60 });

/** Group names as the owner typed them, trimmed, without blanks or duplicates (case-insensitive). */
export function normalizeGroupRules(raw, fallback = []) {
  if (!Array.isArray(raw)) return [...fallback];
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const rule = item.replace(/\s+/g, " ").trim().slice(0, ROUTINE_GROUP_LIMITS.maxRuleChars);
    if (!rule || out.some((r) => r.toLowerCase() === rule.toLowerCase())) continue;
    out.push(rule);
    if (out.length >= ROUTINE_GROUP_LIMITS.maxRules) break;
  }
  return out;
}

/** True when `name` starts with `prefix` as whole words ("Reports · Weekly", not "Reportsx"). */
export function startsWithName(name, prefix) {
  const text = String(name ?? "");
  const head = String(prefix ?? "");
  if (!head || text.length < head.length || text.slice(0, head.length).toLowerCase() !== head.toLowerCase()) return false;
  return text.length === head.length || BOUNDARY.test(text[head.length]) || BOUNDARY.test(head.at(-1));
}

/**
 * A routine's group: the first rule its name starts with, else its project.
 * Null when neither is known (the routine stands alone).
 * @param {{ label: string, projectId?: string | null, projectTitle?: string }} routine
 */
export function routineGroupOf(routine, rules = []) {
  const rule = rules.find((r) => startsWithName(routine.label, r));
  if (rule) return { id: `rule:${rule.toLowerCase()}`, label: rule };
  if (routine.projectId) return { id: `project:${routine.projectId}`, label: routine.projectTitle || "Routines" };
  return null;
}

/**
 * The routines of one section, gathered into their groups, in the order the
 * routines come (a group sits where its first routine would): each entry is
 * { id, label, routines }. A routine with no project known is a group of one.
 */
export function groupRoutines(routines, rules = []) {
  const groups = new Map();
  const entries = [];
  for (const routine of routines) {
    const group = routineGroupOf(routine, rules) ?? { id: `solo:${routine.key}`, label: "" };
    let entry = groups.get(group.id);
    if (!entry) {
      entry = { id: group.id, label: group.label, routines: [] };
      groups.set(group.id, entry);
      entries.push(entry);
    }
    entry.routines.push(routine);
  }
  return entries;
}

/**
 * A routine's name on its tile, which has room for a word or two: the group's
 * name taken off the front ("Reports · Daily sales" in Reports reads "Daily
 * sales", "Garden morning check" in garden "Morning check") and a
 * trailing note in parentheses dropped ("Apply (master)" reads "Apply"). The
 * full name stays in the tooltip, and is kept when nothing would be left.
 */
export function shortRoutineName(name, groupLabel) {
  const full = String(name ?? "").trim();
  let text = full.replace(/\s*\([^()]*\)$/, "").trim() || full;
  if (groupLabel && startsWithName(text, groupLabel)) {
    const rest = text.slice(groupLabel.length).replace(LEADING_SEPARATORS, "").trim();
    if (rest) text = rest[0].toUpperCase() + rest.slice(1);
  }
  return text;
}

/**
 * Keeps the order the owner last saw: entries and the routines inside groups
 * sort by their place in `previous` (ids and routine keys, as orderKeys
 * returns), and anything new keeps its own order after them. Used while the
 * pointer is over the sidebar, so a row never moves under it.
 */
export function holdOrder(entries, previous) {
  if (!previous?.length) return entries;
  const at = new Map(previous.map((key, index) => [key, index]));
  const place = (list, keyOf) =>
    list
      .map((item, index) => ({ item, index, held: at.get(keyOf(item)) ?? Infinity }))
      .sort((a, b) => a.held - b.held || a.index - b.index)
      .map(({ item }) => item);
  return place(entries, (entry) => entry.id).map((entry) => (entry.routines ? { ...entry, routines: place(entry.routines, (r) => r.key) } : entry));
}

/** The ids and routine keys of `entries`, in drawing order (holdOrder's `previous`). */
export function orderKeys(entries) {
  return entries.flatMap((entry) => [entry.id, ...(entry.routines ?? [entry.routine]).map((r) => r.key)]);
}
