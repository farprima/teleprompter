import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  type Store,
  clampSetting,
  countWords,
  formatDuration,
  loadScript,
  loadSettings,
  pixelsPerSecond,
  sanitizeSettings,
  saveScript,
  saveSettings,
  wordsPerMinute,
} from "../src/core";

function memoryStore(): Store {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

describe("clampSetting", () => {
  it("keeps values inside the limits", () => {
    expect(clampSetting("speed", 0)).toBe(1);
    expect(clampSetting("speed", 99)).toBe(30);
    expect(clampSetting("fontSize", 10)).toBe(24);
  });

  it("snaps to the step without float noise", () => {
    expect(clampSetting("lineHeight", 1.23)).toBe(1.2);
    expect(clampSetting("fontSize", 57)).toBe(56);
  });

  it("falls back to the default for non-finite input", () => {
    expect(clampSetting("speed", Number.NaN)).toBe(DEFAULTS.speed);
  });
});

describe("sanitizeSettings", () => {
  it("returns the defaults for junk", () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULTS);
    expect(sanitizeSettings("x")).toEqual(DEFAULTS);
  });

  it("keeps valid fields, clamps numbers and ignores wrong types", () => {
    const out = sanitizeSettings({ speed: 100, mirror: true, fontSize: "big", width: 50 });
    expect(out).toEqual({ ...DEFAULTS, speed: 30, mirror: true, width: 50 });
  });
});

describe("pixelsPerSecond", () => {
  it("grows with speed and font size", () => {
    const base = pixelsPerSecond(DEFAULTS);
    expect(pixelsPerSecond({ ...DEFAULTS, speed: DEFAULTS.speed * 2 })).toBeCloseTo(base * 2);
    expect(pixelsPerSecond({ ...DEFAULTS, fontSize: DEFAULTS.fontSize * 2 })).toBeCloseTo(base * 2);
  });

  it("reads the default text at a comfortable pace", () => {
    const linesPerSecond = pixelsPerSecond(DEFAULTS) / (DEFAULTS.fontSize * DEFAULTS.lineHeight);
    expect(linesPerSecond).toBeGreaterThan(0.2);
    expect(linesPerSecond).toBeLessThan(0.6);
  });
});

describe("countWords", () => {
  it("counts words across lines and spaces", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   \n ")).toBe(0);
    expect(countWords(" Halo, saya Farhan.\n\nTerima kasih ")).toBe(5);
  });
});

describe("formatDuration", () => {
  it("formats minutes and hours", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65.4)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(-3)).toBe("0:00");
  });
});

describe("persistence", () => {
  it("round-trips the script and settings", () => {
    const store = memoryStore();
    expect(loadScript(store)).toBe("");
    expect(loadSettings(store)).toEqual(DEFAULTS);
    saveScript(store, "Halo");
    saveSettings(store, { ...DEFAULTS, speed: 9 });
    expect(loadScript(store)).toBe("Halo");
    expect(loadSettings(store).speed).toBe(9);
  });

  it("survives corrupt settings", () => {
    const store = memoryStore();
    store.setItem("teleprompter.settings", "{not json");
    expect(loadSettings(store)).toEqual(DEFAULTS);
  });
});

describe("wordsPerMinute", () => {
  it("converts scroll speed to reading pace", () => {
    // 100 words over 1000 px at 50 px/s takes 20 s, so 300 wpm.
    expect(wordsPerMinute(100, 1000, 50)).toBe(300);
    expect(wordsPerMinute(100, 0, 50)).toBe(0);
  });
});
