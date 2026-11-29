/**
 * Shared immutable constants for Focus Mode.
 * Used across the background service worker, toolbar popup, and blocked pages.
 */

export const STORAGE_KEY = 'focusModeSettings';
export const PROGRESS_STORAGE_KEY = 'focusModeProgress';
export const CUSTOM_VISUALS_STORAGE_KEY = 'focusModeCustomVisuals';
export const THEME_LOCAL_MIRROR_KEY = 'focus-mode-theme';
export const RULESET_ID = 'focus_block_ruleset';

export const PAUSE_DURATION_MS = 10 * 60 * 1000; // Default 10 minutes
export const VALID_PAUSE_MINUTES = Object.freeze([5, 10, 15, 20, 30]);
export const CUSTOM_RULE_ID_BASE = 1000;
export const MAX_CUSTOM_SITES = 15;

export const ALARMS = Object.freeze({
  FOCUS_TRANSITION: 'focus_transition',
  PAUSE_EXPIRY: 'pause_expiry',
});

export const MESSAGE_TYPES = Object.freeze({
  SYNC_STATE: 'SYNC_STATE',
  SET_MASTER_ENABLED: 'SET_MASTER_ENABLED',
  UPDATE_SCHEDULE: 'UPDATE_SCHEDULE',
  UPDATE_PERSONALISATION: 'UPDATE_PERSONALISATION',
  ADD_CUSTOM_SITE: 'ADD_CUSTOM_SITE',
  REMOVE_CUSTOM_SITE: 'REMOVE_CUSTOM_SITE',
  RECORD_BLOCKED_VISIT: 'RECORD_BLOCKED_VISIT',
  START_PAUSE: 'START_PAUSE',
  CANCEL_PAUSE: 'CANCEL_PAUSE',
  SET_THEME: 'SET_THEME',
});

export const MODES = Object.freeze({
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  INACTIVE: 'INACTIVE',
  OFF: 'OFF',
});

export const VALID_THEMES = Object.freeze(['system', 'light', 'dark']);
export const VALID_TONES = Object.freeze(['balanced', 'warm', 'direct']);
export const VALID_FREQUENCIES = Object.freeze(['adaptive', 'calm', 'minimal']);
export const VALID_SCENE_MODES = Object.freeze(['auto', 'stanford', 'harvard', 'custom']);

/** Monday (1) through Sunday (0) in display order. */
export const DAYS_OF_WEEK = Object.freeze([
  { id: 1, short: 'M', label: 'Mon' },
  { id: 2, short: 'T', label: 'Tue' },
  { id: 3, short: 'W', label: 'Wed' },
  { id: 4, short: 'T', label: 'Thu' },
  { id: 5, short: 'F', label: 'Fri' },
  { id: 6, short: 'S', label: 'Sat' },
  { id: 0, short: 'S', label: 'Sun' },
]);

export const DEFAULT_PRIORITIES = Object.freeze([
  'VLM',
  'GRE',
  'Road to Stanford',
]);

export const DEFAULT_SETTINGS = Object.freeze({
  masterEnabled: true,
  startTime: '07:00',
  endTime: '20:00',
  activeDays: [1, 2, 3, 4, 5, 6, 0],
  pauseDurationMinutes: 10,
  pauseUntil: null,
  theme: 'system',
  userName: 'Abod',
  priorities: DEFAULT_PRIORITIES,
  companionTone: 'balanced',
  reminderFrequency: 'adaptive',
  sceneMode: 'auto',
  customLabel: '',
  customSites: [],
  showProgress: true,
});

/**
 * Restricted sites covered by the static DNR ruleset and one-shot activation sweep.
 * Match patterns strictly mirror host_permissions in manifest.json.
 */
export const SITES = Object.freeze([
  {
    id: 'youtube',
    name: 'YouTube',
    domainsText: 'youtube.com · youtu.be',
    homeUrl: 'https://www.youtube.com/',
    blockedPath: 'src/blocked/youtube.html',
    matchPatterns: [
      '*://*.youtube.com/*',
      '*://*.youtu.be/*',
      '*://*.youtube-nocookie.com/*',
    ],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    domainsText: 'linkedin.com · lnkd.in',
    homeUrl: 'https://www.linkedin.com/',
    blockedPath: 'src/blocked/linkedin.html',
    matchPatterns: [
      '*://*.linkedin.com/*',
      '*://*.lnkd.in/*',
    ],
  },
  {
    id: 'amazon',
    name: 'Amazon Türkiye',
    domainsText: 'amazon.com.tr',
    homeUrl: 'https://www.amazon.com.tr/',
    blockedPath: 'src/blocked/amazon.html',
    matchPatterns: [
      '*://*.amazon.com.tr/*',
    ],
  },
]);

export const SITE_BY_ID = Object.freeze(
  Object.fromEntries(SITES.map((site) => [site.id, site]))
);
