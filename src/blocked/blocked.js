/**
 * Focus Mode — Minimal, High-Contrast Full-Screen Blocked Page Controller.
 *
 * - Supports built-in Harvard & Stanford campus scenes (auto 50/50, Stanford only,
 *   Harvard only) or user-supplied local custom background, emblem, and label.
 * - Loads ONLY the single selected background and emblem per page open.
 * - Ticks strictly while the tab is visible using wall-clock timestamps.
 */

import {
  CUSTOM_VISUALS_STORAGE_KEY,
  MESSAGE_TYPES,
  MODES,
  PROGRESS_STORAGE_KEY,
  SITE_BY_ID,
  STORAGE_KEY,
} from '../shared/constants.js';
import { selectCompanionReminder } from '../shared/companion.js';
import { summariseProgress } from '../shared/progress.js';
import {
  evaluateFocusState,
  formatClockTime,
  formatCountdown,
  normaliseSettings,
  parseCustomDomain,
} from '../shared/schedule.js';

const siteId = document.body.dataset.site || 'youtube';
let site = SITE_BY_ID[siteId] || SITE_BY_ID.youtube;

if (siteId === 'custom') {
  const params = new URLSearchParams(window.location.search);
  const parsed = parseCustomDomain(params.get('domain') || '');
  const domain = parsed.valid ? parsed.domain : 'website';
  site = {
    id: 'custom',
    name: domain,
    homeUrl: parsed.valid ? `https://${domain}/` : 'about:blank',
  };
  document.title = `Focus Mode — ${domain}`;
}

const CAMPUS_THEMES = Object.freeze({
  stanford: {
    id: 'stanford',
    name: 'Stanford University',
    imagePath: '../../assets/backgrounds/stanford-campus.webp',
    logoPath: '../../assets/logos/stanford-emblem.webp',
  },
  harvard: {
    id: 'harvard',
    name: 'Harvard University',
    imagePath: '../../assets/backgrounds/harvard-campus.webp',
    logoPath: '../../assets/logos/harvard-emblem.webp',
  },
});

const els = {
  bgImage: document.getElementById('bg-image'),
  uniBadge: document.getElementById('uni-badge'),
  uniEmblem: document.getElementById('uni-emblem'),
  uniDivider: document.querySelector('.uni-divider'),
  uniName: document.getElementById('uni-name'),
  siteChip: document.getElementById('site-chip'),
  siteChipText: document.getElementById('site-chip-text'),
  lead: document.getElementById('companion-lead'),
  sub: document.getElementById('companion-sub'),
  timer: document.getElementById('timer-readout'),
  priorities: document.getElementById('priorities-line'),
  actionRow: document.getElementById('action-row'),
  continueBtn: document.getElementById('continue-btn'),
  resumeBtn: document.getElementById('resume-btn'),
};

// Pick default auto campus once per page open so background never flickers on re-render.
const autoCampusKey = Math.random() < 0.5 ? 'stanford' : 'harvard';

let currentSettings = null;
let currentCustomVisuals = {};
let currentProgress = null;
let currentReminder = null;
let tickTimerId = null;
let lastRenderedMode = null;
let loadedBgSrc = '';

function applyVisualTheme() {
  const mode = currentSettings?.sceneMode || 'auto';
  const fallbackCampus = CAMPUS_THEMES[autoCampusKey];

  let bgSrc = fallbackCampus.imagePath;
  let logoSrc = fallbackCampus.logoPath;
  let labelText = fallbackCampus.name;
  let uniAttr = fallbackCampus.id;

  if (mode === 'stanford' || mode === 'harvard') {
    const preset = CAMPUS_THEMES[mode];
    bgSrc = preset.imagePath;
    logoSrc = preset.logoPath;
    labelText = preset.name;
    uniAttr = preset.id;
  } else if (mode === 'custom') {
    bgSrc = currentCustomVisuals?.backgroundDataUrl || CAMPUS_THEMES.stanford.imagePath;
    logoSrc = currentCustomVisuals?.emblemDataUrl || '';
    labelText = currentSettings?.customLabel || '';
    uniAttr = 'custom';
  }

  els.uniBadge.dataset.uni = uniAttr;

  const hasLogo = Boolean(logoSrc);
  const hasLabel = Boolean(labelText);

  els.uniEmblem.hidden = !hasLogo;
  if (hasLogo) {
    els.uniEmblem.onerror = () => {
      els.uniEmblem.hidden = true;
      if (els.uniDivider) els.uniDivider.hidden = true;
      if (!hasLabel) els.uniBadge.hidden = true;
    };
    if (els.uniEmblem.getAttribute('src') !== logoSrc) {
      els.uniEmblem.src = logoSrc;
    }
    els.uniEmblem.alt = hasLabel ? `${labelText} emblem` : 'Custom emblem';
  }

  els.uniName.hidden = !hasLabel;
  els.uniName.textContent = labelText;

  if (els.uniDivider) {
    els.uniDivider.hidden = !(hasLogo && hasLabel);
  }
  els.uniBadge.hidden = !(hasLogo || hasLabel);

  if (loadedBgSrc !== bgSrc) {
    loadedBgSrc = bgSrc;
    const reveal = () => els.bgImage.classList.add('is-loaded');
    els.bgImage.classList.remove('is-loaded');
    els.bgImage.addEventListener('load', reveal, { once: true });
    els.bgImage.src = bgSrc;
    if (els.bgImage.complete && els.bgImage.naturalWidth > 0) {
      reveal();
    }
  }
}

function renderLiveState() {
  if (!currentSettings) return;

  const nowMs = Date.now();
  const state = evaluateFocusState(currentSettings, nowMs);

  els.siteChip.dataset.mode = state.mode;
  els.priorities.textContent = currentSettings.priorities.join('  •  ');

  if (state.mode === MODES.ACTIVE) {
    const endClock = formatClockTime(state.sessionEndMs) || currentSettings.endTime;
    els.siteChipText.textContent = `${site.name} · Until ${endClock}`;
    els.timer.textContent = formatCountdown(state.remainingMs);
    els.timer.hidden = false;

    if (currentReminder) {
      els.lead.textContent = currentReminder.lead;
      els.sub.textContent = currentReminder.emphasis || '';
      els.sub.hidden = !currentReminder.emphasis;
    }

    els.actionRow.hidden = true;
    els.continueBtn.hidden = true;
    els.resumeBtn.hidden = true;

    if (state.remainingMs === 0 && lastRenderedMode === MODES.ACTIVE) {
      void refreshFromServiceWorker(false);
    }
  } else if (state.mode === MODES.PAUSED) {
    const pauseClock = formatClockTime(state.pauseUntil);
    els.siteChipText.textContent = `${site.name} · Paused until ${pauseClock}`;
    els.lead.textContent = `Take a short pause, ${currentSettings.userName}.`;
    els.sub.textContent = `Focus resumes automatically at ${pauseClock}.`;
    els.sub.hidden = false;
    els.timer.textContent = formatCountdown(state.pauseRemainingMs, { compactUnderHour: true });
    els.timer.hidden = false;

    els.actionRow.hidden = false;
    els.continueBtn.hidden = false;
    els.resumeBtn.hidden = false;

    if (state.pauseRemainingMs === 0 && lastRenderedMode === MODES.PAUSED) {
      void refreshFromServiceWorker(false);
    }
  } else if (state.mode === MODES.OFF) {
    els.siteChipText.textContent = 'Focus Mode is off';
    els.lead.textContent = 'Focus Mode is turned off.';
    els.sub.textContent = `Access to ${site.name} is open.`;
    els.sub.hidden = false;
    els.timer.hidden = true;

    els.actionRow.hidden = false;
    els.continueBtn.hidden = false;
    els.resumeBtn.hidden = true;
  } else {
    els.siteChipText.textContent = 'Focus session complete';
    els.lead.textContent = `Well done, ${currentSettings.userName}.`;
    els.sub.textContent = state.nextSessionStartMs
      ? `Your focus session has ended. Next session starts at ${formatClockTime(state.nextSessionStartMs)}.`
      : 'Your focus session has ended.';
    els.sub.hidden = false;
    els.timer.hidden = true;

    els.actionRow.hidden = false;
    els.continueBtn.hidden = false;
    els.resumeBtn.hidden = true;
  }

  lastRenderedMode = state.mode;
}

async function loadCustomVisuals() {
  const stored = await chrome.storage.local.get(CUSTOM_VISUALS_STORAGE_KEY);
  currentCustomVisuals = stored[CUSTOM_VISUALS_STORAGE_KEY] || {};
}

async function refreshFromServiceWorker(recordVisit = false) {
  await loadCustomVisuals();

  try {
    const payload = recordVisit
      ? { type: MESSAGE_TYPES.RECORD_BLOCKED_VISIT, siteId: site.id, siteName: site.name }
      : { type: MESSAGE_TYPES.SYNC_STATE };

    const response = await chrome.runtime.sendMessage(payload);
    if (response?.ok && response.settings) {
      currentSettings = normaliseSettings(response.settings);
      currentProgress = response.progressSummary || currentProgress;
      if (response.reminder) {
        currentReminder = response.reminder;
      }
      applyVisualTheme();
      renderLiveState();
      return;
    }
  } catch {
    // Fall back directly to storage if SW is temporarily unavailable.
  }

  const stored = await chrome.storage.local.get([STORAGE_KEY, PROGRESS_STORAGE_KEY]);
  currentSettings = normaliseSettings(stored[STORAGE_KEY]);
  currentProgress = summariseProgress(stored[PROGRESS_STORAGE_KEY], Date.now());
  const state = evaluateFocusState(currentSettings, Date.now());
  if (!currentReminder) {
    currentReminder = selectCompanionReminder({
      settings: currentSettings,
      siteId: site.id,
      siteName: site.name,
      attemptCount: Math.max(1, currentProgress.dailyAttempts.total),
      remainingMs: state.remainingMs,
      endClock: formatClockTime(state.sessionEndMs) || currentSettings.endTime,
    });
  }
  applyVisualTheme();
  renderLiveState();
}

function wireActions() {
  els.continueBtn.href = site.homeUrl;
  els.continueBtn.textContent = `Continue to ${site.name}`;

  els.resumeBtn.addEventListener('click', async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.CANCEL_PAUSE });
      if (response?.ok && response.settings) {
        currentSettings = normaliseSettings(response.settings);
        renderLiveState();
      }
    } catch (err) {
      console.error('[Focus Mode] Resume button failed:', err);
    }
  });
}

function startVisibleTicker() {
  if (tickTimerId !== null || document.visibilityState !== 'visible') return;
  tickTimerId = window.setInterval(renderLiveState, 1000);
}

function stopVisibleTicker() {
  if (tickTimerId === null) return;
  window.clearInterval(tickTimerId);
  tickTimerId = null;
}

async function init() {
  wireActions();
  await refreshFromServiceWorker(true);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void refreshFromServiceWorker(false);
      startVisibleTicker();
    } else {
      stopVisibleTicker();
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;

    if (changes[CUSTOM_VISUALS_STORAGE_KEY]) {
      currentCustomVisuals = changes[CUSTOM_VISUALS_STORAGE_KEY].newValue || {};
      applyVisualTheme();
    }

    if (changes[STORAGE_KEY]?.newValue) {
      const updated = normaliseSettings(changes[STORAGE_KEY].newValue);
      const personalisationChanged =
        !currentSettings ||
        updated.userName !== currentSettings.userName ||
        updated.companionTone !== currentSettings.companionTone ||
        updated.reminderFrequency !== currentSettings.reminderFrequency ||
        JSON.stringify(updated.priorities) !== JSON.stringify(currentSettings.priorities);

      currentSettings = updated;
      applyVisualTheme();

      if (personalisationChanged) {
        const st = evaluateFocusState(currentSettings, Date.now());
        currentReminder = selectCompanionReminder({
          settings: currentSettings,
          siteId: site.id,
          siteName: site.name,
          attemptCount: Math.max(1, currentProgress?.dailyAttempts?.total || 1),
          remainingMs: st.remainingMs,
          endClock: formatClockTime(st.sessionEndMs) || currentSettings.endTime,
        });
      }
      renderLiveState();
    }
  });

  window.addEventListener('unload', stopVisibleTicker);
  startVisibleTicker();
}

void init();
