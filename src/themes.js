/**
 * The ready-made themes on the Settings page: one click sets the whole look.
 * A theme is a set of ordinary settings, so nothing about it is stored: the
 * current one is the theme whose values match. Anything else is "own".
 */
const glow = (accent, intensity, ditherSize, ditherStyle) => ({ mode: "half-circle", accent, intensity, dither: true, ditherSize, ditherStyle });
const picture = (imageSource, intensity, ditherSize, ditherStyle) => ({ mode: "image", imageSource, intensity, dither: true, ditherSize, ditherStyle });

export const OWN_THEME = "own";
/** `glass` is the glass strength. Glow is what a new install shows, in T3's own color. */
export const THEMES = Object.freeze([
  { id: "glow", label: "Glow", look: glow("theme", 45, "medium", "bayer"), glass: 85 },
  { id: "coral", label: "Coral", look: glow("#f97316", 76, "large", "spectrum"), glass: 74 },
  { id: "wave", label: "Wave", look: picture("wave", 80, "large", "spectrum"), glass: 68 },
  { id: "sunset", label: "Sunset", look: picture("sunset", 74, "large", "bayer"), glass: 66 },
  { id: "planet", label: "Planet", look: picture("planet", 82, "large", "spectrum"), glass: 64 },
].map(Object.freeze));

/** The id of the theme these settings are, or null for a look of one's own. */
export function themeOf(settings) {
  const { composerGradient: g, glass } = settings;
  const same = ({ look, glass: strength }) => glass.enabled && glass.strength === strength && Object.keys(look).every((key) => g[key] === look[key]);
  return THEMES.find(same)?.id ?? null;
}

/**
 * Settings with a theme applied. A look of one's own is kept when a theme
 * replaces it, and "own" brings it back. Match colors is a choice apart from the theme.
 */
export function withTheme(settings, id) {
  const { composerGradient: g, glass } = settings;
  const current = themeOf(settings);
  if (id === OWN_THEME) {
    const kept = settings.ownLook;
    return current && kept ? { ...settings, composerGradient: { ...kept.composerGradient, enabled: true, matchColors: g.matchColors }, glass: { ...kept.glass } } : settings;
  }
  const theme = THEMES.find((t) => t.id === id);
  if (!theme) return settings;
  return {
    ...settings,
    composerGradient: { ...g, ...theme.look, enabled: true },
    glass: { ...glass, enabled: true, strength: theme.glass },
    ownLook: current ? settings.ownLook : { composerGradient: { ...g }, glass: { ...glass } },
  };
}
