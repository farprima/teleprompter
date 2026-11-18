import "./style.css";
import {
  type Settings,
  LIMITS,
  clamp,
  clampSetting,
  countWords,
  formatDuration,
  loadScript,
  loadSettings,
  pixelsPerSecond,
  wordsPerMinute,
  saveScript,
  saveSettings,
} from "./core";

/** Average speaking pace used for the length estimate in the editor. */
const SPEAKING_WPM = 140;
/** Lines moved by the left and right arrow keys. */
const JUMP_LINES = 3;
/** Milliseconds without mouse movement before the controls hide while playing. */
const IDLE_MS = 2500;

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing`);
  return el as T;
}

const editor = $("editor");
const scriptInput = $<HTMLTextAreaElement>("script");
const stats = $("stats");
const fileInput = $<HTMLInputElement>("file");
const startButton = $<HTMLButtonElement>("start");
const prompter = $("prompter");
const viewport = $("viewport");
const text = $("text");
const guide = $("guide");
const countdownEl = $("countdown");
const countdownNumber = $("countdown-number");
const fullscreenButton = $<HTMLButtonElement>("fullscreen");
const playButton = $<HTMLButtonElement>("play");
const speedEl = $("speed");
const remainingEl = $("remaining");
const progressEl = $("progress");

const store = window.localStorage;
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
let settings: Settings = loadSettings(store);

// Prompter state.
let offset = 0;
let scriptWords = 0;
let playing = false;
let countdownTimer: number | undefined;
let lastFrame: number | undefined;
let idleTimer: number | undefined;
let wakeLock: WakeLockSentinel | null = null;

// ---- Settings ----

const numericInputs = [...document.querySelectorAll<HTMLInputElement>('input[type="range"][data-key]')];
const mirrorInput = $<HTMLInputElement>("mirror");

function formatSetting(key: keyof typeof LIMITS, value: number): string {
  switch (key) {
    case "fontSize":
      return `${value}px`;
    case "width":
    case "guide":
      return `${value}%`;
    case "lineHeight":
      return value.toFixed(1);
    case "countdown":
      return value === 0 ? "off" : `${value}s`;
    case "speed":
      return String(value);
  }
}

function renderSettings(): void {
  for (const input of numericInputs) {
    const key = input.dataset.key as keyof typeof LIMITS;
    input.value = String(settings[key]);
    const output = document.querySelector(`output[data-for="${key}"]`);
    if (output) output.textContent = formatSetting(key, settings[key]);
  }
  mirrorInput.checked = settings.mirror;
}

function update(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch };
  saveSettings(store, settings);
  renderSettings();
  if (!prompter.hidden) layout();
}

for (const input of numericInputs) {
  const key = input.dataset.key as keyof typeof LIMITS;
  Object.assign(input, LIMITS[key]);
  input.addEventListener("input", () => update({ [key]: clampSetting(key, Number(input.value)) }));
}
mirrorInput.addEventListener("change", () => update({ mirror: mirrorInput.checked }));

// ---- Editor ----

function renderStats(): void {
  const words = countWords(scriptInput.value);
  stats.textContent =
    words === 0
      ? "No script yet."
      : `${words} words, about ${formatDuration((words / SPEAKING_WPM) * 60)} read aloud at ${SPEAKING_WPM} wpm.`;
  startButton.disabled = words === 0;
}

scriptInput.value = loadScript(store);
scriptInput.addEventListener("input", () => {
  saveScript(store, scriptInput.value);
  renderStats();
});

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  scriptInput.value = await file.text();
  saveScript(store, scriptInput.value);
  renderStats();
  fileInput.value = "";
});

startButton.addEventListener("click", openPrompter);
scriptInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    openPrompter();
  }
});

// ---- Prompter ----

function lineHeightPx(): number {
  return settings.fontSize * settings.lineHeight;
}

function maxOffset(): number {
  return Math.max(0, text.offsetHeight - viewport.clientHeight);
}

function layout(): void {
  const vh = viewport.clientHeight;
  const guideTop = (vh * settings.guide) / 100;
  // Padding lets the first line start on the reading line and the last line end on it.
  text.style.fontSize = `${settings.fontSize}px`;
  text.style.lineHeight = String(settings.lineHeight);
  text.style.width = `${settings.width}%`;
  text.style.paddingTop = `${guideTop}px`;
  text.style.paddingBottom = `${vh - guideTop - lineHeightPx()}px`;
  text.classList.toggle("mirror", settings.mirror);
  guide.style.top = `${guideTop}px`;
  guide.style.height = `${lineHeightPx()}px`;
  // Center the countdown on the reading line, kept far enough from the edges to fit.
  countdownNumber.style.top = `${clamp(guideTop + lineHeightPx() / 2, vh * 0.25, vh * 0.75)}px`;
  setOffset(offset);
}

function setOffset(value: number): void {
  offset = clamp(value, 0, maxOffset());
  text.style.transform = `translateY(${-offset}px)`;
  renderHud();
}

function renderHud(): void {
  const max = maxOffset();
  playButton.textContent = playing || countdownTimer !== undefined ? "Pause" : "Play";
  const pace = wordsPerMinute(scriptWords, max, pixelsPerSecond(settings));
  speedEl.textContent = `Speed ${settings.speed}, ${Math.round(pace)} wpm`;
  remainingEl.textContent = `-${formatDuration((max - offset) / pixelsPerSecond(settings))}`;
  progressEl.style.width = `${max === 0 ? 100 : (offset / max) * 100}%`;
}

function frame(now: number): void {
  if (!playing) return;
  if (lastFrame !== undefined) {
    // Cap the step so a stalled tab does not jump ahead when it wakes up.
    const seconds = Math.min(now - lastFrame, 100) / 1000;
    setOffset(offset + pixelsPerSecond(settings) * seconds);
    if (offset >= maxOffset()) {
      pause();
      return;
    }
  }
  lastFrame = now;
  requestAnimationFrame(frame);
}

function play(): void {
  if (playing || countdownTimer !== undefined) return;
  if (offset >= maxOffset()) setOffset(0);
  if (offset === 0 && settings.countdown > 0) {
    runCountdown(settings.countdown);
    return;
  }
  playing = true;
  lastFrame = undefined;
  requestAnimationFrame(frame);
  renderHud();
  scheduleIdle();
}

function pause(): void {
  cancelCountdown();
  playing = false;
  renderHud();
  wake();
}

function togglePlay(): void {
  if (playing || countdownTimer !== undefined) pause();
  else play();
}

function runCountdown(seconds: number): void {
  countdownEl.hidden = false;
  countdownNumber.textContent = String(seconds);
  countdownTimer = window.setInterval(() => {
    seconds -= 1;
    if (seconds > 0) {
      countdownNumber.textContent = String(seconds);
      return;
    }
    cancelCountdown();
    playing = true;
    lastFrame = undefined;
    requestAnimationFrame(frame);
    renderHud();
    scheduleIdle();
  }, 1000);
  renderHud();
}

function cancelCountdown(): void {
  window.clearInterval(countdownTimer);
  countdownTimer = undefined;
  countdownEl.hidden = true;
}

function changeSpeed(delta: number): void {
  update({ speed: clampSetting("speed", settings.speed + delta) });
}

/** Shows the controls and cursor, and hides them again after a while if playing. */
function wake(): void {
  prompter.classList.remove("idle");
  scheduleIdle();
}

function scheduleIdle(): void {
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    if (playing) prompter.classList.add("idle");
  }, IDLE_MS);
}

async function keepAwake(): Promise<void> {
  try {
    wakeLock = (await navigator.wakeLock?.request("screen")) ?? null;
  } catch {
    // Not supported or refused: the screen may dim, nothing else breaks.
  }
}

function openPrompter(): void {
  if (countWords(scriptInput.value) === 0) return;
  text.textContent = scriptInput.value.trim();
  scriptWords = countWords(text.textContent);
  editor.hidden = true;
  prompter.hidden = false;
  offset = 0;
  layout();
  void keepAwake();
  wake();
  play();
}

function closePrompter(): void {
  pause();
  if (document.fullscreenElement) void document.exitFullscreen();
  void wakeLock?.release();
  wakeLock = null;
  prompter.hidden = true;
  editor.hidden = false;
  scriptInput.focus();
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    // The browser can refuse (for example outside a user gesture): say so instead of failing silently.
    fullscreenButton.textContent = isMac ? "Press \u2303\u2318F" : "Press F11";
    window.setTimeout(renderFullscreenButton, 2500);
  }
}

function renderFullscreenButton(): void {
  fullscreenButton.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
}

document.addEventListener("fullscreenchange", renderFullscreenButton);

$("back").addEventListener("click", closePrompter);
playButton.addEventListener("click", togglePlay);
$("slower").addEventListener("click", () => changeSpeed(-1));
$("faster").addEventListener("click", () => changeSpeed(1));
fullscreenButton.addEventListener("click", () => void toggleFullscreen());
$("hud").addEventListener("click", (event) => event.stopPropagation());
viewport.addEventListener("click", togglePlay);
prompter.addEventListener("mousemove", wake);

viewport.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? lineHeightPx() : 1;
    setOffset(offset + event.deltaY * scale);
  },
  { passive: false },
);

let touchY: number | undefined;
viewport.addEventListener("touchstart", (event) => (touchY = event.touches[0]?.clientY), { passive: true });
viewport.addEventListener(
  "touchmove",
  (event) => {
    const y = event.touches[0]?.clientY;
    if (y === undefined || touchY === undefined) return;
    event.preventDefault();
    setOffset(offset + touchY - y);
    touchY = y;
  },
  { passive: false },
);

document.addEventListener("keydown", (event) => {
  if (prompter.hidden || event.metaKey || event.ctrlKey || event.altKey) return;
  switch (event.key) {
    case " ":
      togglePlay();
      break;
    case "ArrowUp":
      changeSpeed(1);
      break;
    case "ArrowDown":
      changeSpeed(-1);
      break;
    case "ArrowLeft":
      setOffset(offset - JUMP_LINES * lineHeightPx());
      break;
    case "ArrowRight":
      setOffset(offset + JUMP_LINES * lineHeightPx());
      break;
    case "+":
    case "=":
      update({ fontSize: clampSetting("fontSize", settings.fontSize + LIMITS.fontSize.step) });
      break;
    case "-":
    case "_":
      update({ fontSize: clampSetting("fontSize", settings.fontSize - LIMITS.fontSize.step) });
      break;
    case "m":
    case "M":
      update({ mirror: !settings.mirror });
      break;
    case "f":
    case "F":
      void toggleFullscreen();
      break;
    case "r":
    case "R":
      pause();
      setOffset(0);
      break;
    case "Escape":
      closePrompter();
      break;
    default:
      return;
  }
  event.preventDefault();
  wake();
});

window.addEventListener("resize", () => {
  if (!prompter.hidden) layout();
});

// The wake lock drops when the tab is hidden; take it again on return.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !prompter.hidden) void keepAwake();
});

if (isMac) $("start-hint").innerHTML = "<kbd>&#8984;</kbd> <kbd>Enter</kbd>";
renderSettings();
renderStats();
scriptInput.focus();
