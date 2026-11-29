/**
 * Pure schedule evaluation, validation, and timestamp formatting utilities.
 * Zero Chrome API dependencies so this module can be unit-tested directly in Node.js.
 */

import {
  DEFAULT_PRIORITIES,
  DEFAULT_SETTINGS,
  MAX_CUSTOM_SITES,
  MODES,
  PAUSE_DURATION_MS,
  VALID_FREQUENCIES,
  VALID_PAUSE_MINUTES,
  VALID_SCENE_MODES,
  VALID_THEMES,
  VALID_TONES,
} from './constants.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const BUILTIN_DOMAINS = new Set([
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'linkedin.com',
  'lnkd.in',
  'amazon.com.tr',
]);

/**
 * Normalise and validate a user-entered domain (e.g. "https://www.reddit.com/r/ml" -> "reddit.com").
 * Returns { valid: true, domain } or { valid: false, error }.
 */
export function parseCustomDomain(input) {
  if (typeof input !== 'string' || !input.trim()) {
    return { valid: false, error: 'Enter a website domain (e.g. reddit.com).' };
  }
  let cleaned = input.trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//, '');
  cleaned = cleaned.split(/[/?#]/)[0];
  cleaned = cleaned.replace(/:\d+$/, '');
  cleaned = cleaned.replace(/^www\./, '');
  cleaned = cleaned.replace(/\.$/, '');

  if (!DOMAIN_PATTERN.test(cleaned)) {
    return { valid: false, error: 'Enter a valid domain such as reddit.com or x.com.' };
  }
  if (BUILTIN_DOMAINS.has(cleaned)) {
    return { valid: false, error: `${cleaned} is already protected by default.` };
  }
  return { valid: true, domain: cleaned };
}

export function sanitiseCustomSites(rawSites) {
  if (!Array.isArray(rawSites)) return [];
  const seen = new Set();
  const clean = [];
  for (const item of rawSites) {
    const parsed = parseCustomDomain(item);
    if (parsed.valid && !seen.has(parsed.domain)) {
      seen.add(parsed.domain);
      clean.push(parsed.domain);
      if (clean.length >= MAX_CUSTOM_SITES) break;
    }
  }
  return clean;
}

/**
 * Parse a 24-hour "HH:MM" string into hours, minutes, and total minutes from midnight.
 * Returns null if invalid.
 */
export function parseTimeString(timeStr) {
  if (typeof timeStr !== 'string') return null;
  const match = TIME_PATTERN.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return {
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
  };
}

/**
 * Validate user-submitted schedule inputs.
 */
export function validateSchedule({ startTime, endTime, activeDays }) {
  const start = parseTimeString(startTime);
  const end = parseTimeString(endTime);

  if (!start || !end) {
    return { valid: false, error: 'Please enter valid start and end times (HH:MM).' };
  }

  if (start.totalMinutes === end.totalMinutes) {
    return { valid: false, error: 'Start and end times must be different.' };
  }

  if (!Array.isArray(activeDays)) {
    return { valid: false, error: 'Select at least one active day.' };
  }

  const cleanDays = [...new Set(activeDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
  if (cleanDays.length === 0) {
    return { valid: false, error: 'Select at least one active day.' };
  }

  return { valid: true, cleanDays };
}

/**
 * Sanitise an array of up to 3 user priority strings.
 */
export function sanitisePriorities(rawPriorities) {
  if (!Array.isArray(rawPriorities)) {
    return [...DEFAULT_PRIORITIES];
  }
  const cleaned = rawPriorities
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, 48) : ''))
    .filter(Boolean)
    .slice(0, 3);
  return cleaned.length > 0 ? cleaned : [...DEFAULT_PRIORITIES];
}

/**
 * Merge persisted raw settings with safe defaults (preserves v1 saved settings cleanly).
 */
export function normaliseSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};

  const startValid = parseTimeString(source.startTime);
  const endValid = parseTimeString(source.endTime);
  const timesValid = Boolean(
    startValid && endValid && startValid.totalMinutes !== endValid.totalMinutes
  );

  const rawDays = Array.isArray(source.activeDays)
    ? [...new Set(source.activeDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    : null;

  const activeDays = rawDays && rawDays.length > 0 ? rawDays : [...DEFAULT_SETTINGS.activeDays];

  const pauseUntil =
    typeof source.pauseUntil === 'number' && Number.isFinite(source.pauseUntil)
      ? source.pauseUntil
      : null;

  const theme = VALID_THEMES.includes(source.theme) ? source.theme : DEFAULT_SETTINGS.theme;

  const rawName = typeof source.userName === 'string' ? source.userName.trim().slice(0, 32) : '';
  const userName = rawName || DEFAULT_SETTINGS.userName;

  const companionTone = VALID_TONES.includes(source.companionTone)
    ? source.companionTone
    : DEFAULT_SETTINGS.companionTone;

  const reminderFrequency = VALID_FREQUENCIES.includes(source.reminderFrequency)
    ? source.reminderFrequency
    : DEFAULT_SETTINGS.reminderFrequency;

  const sceneMode = VALID_SCENE_MODES.includes(source.sceneMode)
    ? source.sceneMode
    : DEFAULT_SETTINGS.sceneMode;

  const customLabel =
    typeof source.customLabel === 'string' ? source.customLabel.trim().slice(0, 40) : '';

  const pauseDurationMinutes = VALID_PAUSE_MINUTES.includes(source.pauseDurationMinutes)
    ? source.pauseDurationMinutes
    : DEFAULT_SETTINGS.pauseDurationMinutes;

  const customSites = sanitiseCustomSites(source.customSites);

  const showProgress =
    typeof source.showProgress === 'boolean'
      ? source.showProgress
      : DEFAULT_SETTINGS.showProgress;

  return {
    masterEnabled:
      typeof source.masterEnabled === 'boolean'
        ? source.masterEnabled
        : DEFAULT_SETTINGS.masterEnabled,
    startTime: timesValid ? source.startTime.trim() : DEFAULT_SETTINGS.startTime,
    endTime: timesValid ? source.endTime.trim() : DEFAULT_SETTINGS.endTime,
    activeDays,
    pauseDurationMinutes,
    pauseUntil,
    theme,
    userName,
    priorities: sanitisePriorities(source.priorities),
    companionTone,
    reminderFrequency,
    sceneMode,
    customLabel,
    customSites,
    showProgress,
  };
}

/**
 * Build a local-timezone Date timestamp for a specific calendar offset from baseDate.
 */
function buildLocalWindow(baseDate, dayOffset, startParts, endParts, isOvernight) {
  const startDate = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + dayOffset,
    startParts.hours,
    startParts.minutes,
    0,
    0
  );

  const endDate = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + dayOffset + (isOvernight ? 1 : 0),
    endParts.hours,
    endParts.minutes,
    0,
    0
  );

  return {
    dayOfWeek: startDate.getDay(),
    startMs: startDate.getTime(),
    endMs: endDate.getTime(),
  };
}

/**
 * Return the active scheduled window { startMs, endMs } if nowMs falls within one, else null.
 * Supports both daytime windows (e.g. 07:00-20:00) and overnight windows (e.g. 22:00-06:00).
 */
export function getActiveSessionWindow(settings, nowMs) {
  const startParts = parseTimeString(settings.startTime);
  const endParts = parseTimeString(settings.endTime);
  if (!startParts || !endParts || startParts.totalMinutes === endParts.totalMinutes) {
    return null;
  }

  const activeSet = new Set(settings.activeDays);
  if (activeSet.size === 0) return null;

  const isOvernight = startParts.totalMinutes > endParts.totalMinutes;
  const baseDate = new Date(nowMs);

  const offsetsToCheck = isOvernight ? [-1, 0] : [0];

  for (const offset of offsetsToCheck) {
    const win = buildLocalWindow(baseDate, offset, startParts, endParts, isOvernight);
    if (activeSet.has(win.dayOfWeek) && nowMs >= win.startMs && nowMs < win.endMs) {
      return { startMs: win.startMs, endMs: win.endMs };
    }
  }

  return null;
}

/**
 * Find the next upcoming focus session window whose startMs > nowMs.
 */
export function getNextSessionWindow(settings, nowMs) {
  const startParts = parseTimeString(settings.startTime);
  const endParts = parseTimeString(settings.endTime);
  if (!startParts || !endParts || startParts.totalMinutes === endParts.totalMinutes) {
    return null;
  }

  const activeSet = new Set(settings.activeDays);
  if (activeSet.size === 0) return null;

  const isOvernight = startParts.totalMinutes > endParts.totalMinutes;
  const baseDate = new Date(nowMs);

  for (let offset = 0; offset <= 8; offset += 1) {
    const win = buildLocalWindow(baseDate, offset, startParts, endParts, isOvernight);
    if (activeSet.has(win.dayOfWeek) && win.startMs > nowMs) {
      return { startMs: win.startMs, endMs: win.endMs };
    }
  }

  return null;
}

/**
 * Evaluate the complete derived Focus Mode state strictly from settings and wall-clock nowMs.
 */
export function evaluateFocusState(rawSettings, nowMs = Date.now()) {
  const settings = normaliseSettings(rawSettings);

  if (!settings.masterEnabled) {
    return {
      mode: MODES.OFF,
      isBlocking: false,
      inScheduleWindow: false,
      sessionStartMs: null,
      sessionEndMs: null,
      nextSessionStartMs: null,
      nextTransitionMs: null,
      remainingMs: 0,
      pauseRemainingMs: 0,
      pauseUntil: null,
      progress: 0,
      evaluatedAt: nowMs,
    };
  }

  const activeWindow = getActiveSessionWindow(settings, nowMs);

  if (activeWindow) {
    const totalMs = Math.max(1, activeWindow.endMs - activeWindow.startMs);
    const remainingMs = Math.max(0, activeWindow.endMs - nowMs);
    const elapsedMs = Math.max(0, nowMs - activeWindow.startMs);
    const progress = Math.min(1, Math.max(0, elapsedMs / totalMs));

    const hasActivePause =
      typeof settings.pauseUntil === 'number' && settings.pauseUntil > nowMs;

    if (hasActivePause) {
      const effectivePauseEndMs = Math.min(settings.pauseUntil, activeWindow.endMs);
      const pauseRemainingMs = Math.max(0, effectivePauseEndMs - nowMs);
      const configuredPauseMs = (settings.pauseDurationMinutes || 10) * 60 * 1000;
      const pauseProgress = Math.min(
        1,
        Math.max(0, 1 - pauseRemainingMs / Math.max(1, configuredPauseMs))
      );

      return {
        mode: MODES.PAUSED,
        isBlocking: false,
        inScheduleWindow: true,
        sessionStartMs: activeWindow.startMs,
        sessionEndMs: activeWindow.endMs,
        nextSessionStartMs: null,
        nextTransitionMs: effectivePauseEndMs,
        remainingMs,
        pauseRemainingMs,
        pauseUntil: effectivePauseEndMs,
        progress: pauseProgress,
        sessionProgress: progress,
        evaluatedAt: nowMs,
      };
    }

    return {
      mode: MODES.ACTIVE,
      isBlocking: true,
      inScheduleWindow: true,
      sessionStartMs: activeWindow.startMs,
      sessionEndMs: activeWindow.endMs,
      nextSessionStartMs: null,
      nextTransitionMs: activeWindow.endMs,
      remainingMs,
      pauseRemainingMs: 0,
      pauseUntil: null,
      progress,
      sessionProgress: progress,
      evaluatedAt: nowMs,
    };
  }

  const nextWindow = getNextSessionWindow(settings, nowMs);

  return {
    mode: MODES.INACTIVE,
    isBlocking: false,
    inScheduleWindow: false,
    sessionStartMs: null,
    sessionEndMs: null,
    nextSessionStartMs: nextWindow ? nextWindow.startMs : null,
    nextTransitionMs: nextWindow ? nextWindow.startMs : null,
    remainingMs: nextWindow ? Math.max(0, nextWindow.startMs - nowMs) : 0,
    pauseRemainingMs: 0,
    pauseUntil: null,
    progress: 0,
    sessionProgress: 0,
    evaluatedAt: nowMs,
  };
}

/**
 * Format milliseconds into HH:MM:SS (or MM:SS when below 1 hour and compactUnderHour is true).
 */
export function formatCountdown(ms, { compactUnderHour = false } = {}) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n) => String(n).padStart(2, '0');

  if (compactUnderHour && hours === 0) {
    return `${pad(minutes)}:${pad(seconds)}`;
  }

  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Format a timestamp into a 24-hour local clock label (e.g. "20:00").
 */
export function formatClockTime(timestampMs) {
  if (typeof timestampMs !== 'number' || !Number.isFinite(timestampMs)) return '';
  const date = new Date(timestampMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
