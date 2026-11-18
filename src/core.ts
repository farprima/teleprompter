// Pure logic: settings, persistence and timing. No DOM here, so it is easy to test.

export interface Settings {
  /** Scroll speed level, 1 (slowest) to 30. */
  speed: number;
  /** Font size in px. */
  fontSize: number;
  /** Text column width as a percentage of the screen. */
  width: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  /** Seconds of countdown before scrolling starts; 0 skips it. */
  countdown: number;
  /** Flip the text horizontally, for use behind a mirror glass. */
  mirror: boolean;
  /** Vertical position of the reading line, as a percentage from the top. */
  guide: number;
}

export const DEFAULTS: Settings = {
  speed: 8,
  fontSize: 56,
  width: 70,
  lineHeight: 1.5,
  countdown: 3,
  mirror: false,
  guide: 35,
};

type NumericKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];

export const LIMITS: Record<NumericKey, { min: number; max: number; step: number }> = {
  speed: { min: 1, max: 30, step: 1 },
  fontSize: { min: 24, max: 160, step: 4 },
  width: { min: 30, max: 100, step: 5 },
  lineHeight: { min: 1, max: 2.5, step: 0.1 },
  countdown: { min: 0, max: 10, step: 1 },
  guide: { min: 10, max: 70, step: 5 },
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Clamps a numeric setting to its limits and snaps it to its step. */
export function clampSetting(key: NumericKey, value: number): number {
  const { min, max, step } = LIMITS[key];
  if (!Number.isFinite(value)) return DEFAULTS[key];
  const snapped = Math.round(value / step) * step;
  // Round away float noise such as 1.2000000000000002.
  return clamp(Number(snapped.toFixed(4)), min, max);
}

/** Builds valid settings from anything (for example JSON from localStorage). */
export function sanitizeSettings(raw: unknown): Settings {
  const input = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const out: Settings = { ...DEFAULTS };
  for (const key of Object.keys(LIMITS) as NumericKey[]) {
    const value = input[key];
    if (typeof value === "number") out[key] = clampSetting(key, value);
  }
  if (typeof input.mirror === "boolean") out.mirror = input.mirror;
  return out;
}

/**
 * Scroll velocity in px per second. It scales with the font size so a given
 * speed level reads at about the same pace whatever the text size.
 */
export function pixelsPerSecond(settings: Pick<Settings, "speed" | "fontSize" | "lineHeight">): number {
  return settings.speed * settings.fontSize * settings.lineHeight * 0.06;
}

/**
 * Reading pace in words per minute when `words` words are spread over `distance`
 * px of scrolling at `pxPerSecond`.
 */
export function wordsPerMinute(words: number, distance: number, pxPerSecond: number): number {
  return distance > 0 ? (words * pxPerSecond * 60) / distance : 0;
}

export function countWords(text: string): number {
  const words = text.trim().split(/\s+/);
  return words[0] === "" ? 0 : words.length;
}

/** Formats seconds as m:ss, or h:mm:ss past an hour. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = String(s % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SCRIPT_KEY = "teleprompter.script";
const SETTINGS_KEY = "teleprompter.settings";

export function loadSettings(store: Store): Settings {
  try {
    return sanitizeSettings(JSON.parse(store.getItem(SETTINGS_KEY) ?? "{}"));
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(store: Store, settings: Settings): void {
  store.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadScript(store: Store): string {
  return store.getItem(SCRIPT_KEY) ?? "";
}

export function saveScript(store: Store, script: string): void {
  store.setItem(SCRIPT_KEY, script);
}
