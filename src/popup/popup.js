/**
 * Focus Mode — Toolbar Popup Controller.
 * Computes live countdowns strictly from wall-clock timestamps and runs a
 * 1-second render interval only while the popup window is open.
 */

import {
  CUSTOM_VISUALS_STORAGE_KEY,
  DAYS_OF_WEEK,
  MESSAGE_TYPES,
  MODES,
  PROGRESS_STORAGE_KEY,
  STORAGE_KEY,
  THEME_LOCAL_MIRROR_KEY,
} from '../shared/constants.js';
import { summariseProgress } from '../shared/progress.js';
import {
  evaluateFocusState,
  formatClockTime,
  formatCountdown,
  normaliseSettings,
  parseCustomDomain,
  validateSchedule,
} from '../shared/schedule.js';

const TONE_LABELS = {
  balanced: 'Balanced',
  warm: 'Warm',
  direct: 'Direct',
};

const els = {
  statusPill: document.getElementById('status-pill'),
  masterToggle: document.getElementById('master-toggle'),
  timerCaption: document.getElementById('timer-caption'),
  windowLabel: document.getElementById('window-label'),
  countdownValue: document.getElementById('countdown-value'),
  progressBar: document.getElementById('progress-bar'),
  progressFill: document.getElementById('progress-fill'),
  heroSubtext: document.getElementById('hero-subtext'),
  progressPercent: document.getElementById('progress-percent'),
  pauseRow: document.getElementById('pause-row'),
  pauseBtn: document.getElementById('pause-btn'),
  resumeBtn: document.getElementById('resume-btn'),
  progressStrip: document.getElementById('progress-strip'),
  progressStripText: document.getElementById('progress-strip-text'),
  sitesList: document.getElementById('sites-list'),
  customSitesList: document.getElementById('custom-sites-list'),
  customSiteForm: document.getElementById('custom-site-form'),
  customSiteInput: document.getElementById('custom-site-input'),
  customSiteFeedback: document.getElementById('custom-site-feedback'),
  sitesSummary: document.getElementById('sites-summary'),
  scheduleSummaryText: document.getElementById('schedule-summary-text'),
  scheduleForm: document.getElementById('schedule-form'),
  startTime: document.getElementById('start-time'),
  endTime: document.getElementById('end-time'),
  pauseDuration: document.getElementById('pause-duration'),
  daysGrid: document.getElementById('days-grid'),
  scheduleFeedback: document.getElementById('schedule-feedback'),
  personaliseSummaryText: document.getElementById('personalise-summary-text'),
  personaliseForm: document.getElementById('personalise-form'),
  prefName: document.getElementById('pref-name'),
  prefP1: document.getElementById('pref-priority-1'),
  prefP2: document.getElementById('pref-priority-2'),
  prefP3: document.getElementById('pref-priority-3'),
  prefTone: document.getElementById('pref-tone'),
  prefFrequency: document.getElementById('pref-frequency'),
  prefSceneMode: document.getElementById('pref-scene-mode'),
  customVisualsBox: document.getElementById('custom-visuals-box'),
  prefCustomLabel: document.getElementById('pref-custom-label'),
  prefBgFile: document.getElementById('pref-bg-file'),
  prefEmblemFile: document.getElementById('pref-emblem-file'),
  bgUploadLabel: document.getElementById('bg-upload-label'),
  emblemUploadLabel: document.getElementById('emblem-upload-label'),
  customVisualsStatus: document.getElementById('custom-visuals-status'),
  resetVisualsBtn: document.getElementById('reset-visuals-btn'),
  prefShowProgress: document.getElementById('pref-show-progress'),
  personaliseFeedback: document.getElementById('personalise-feedback'),
  themeButtons: Array.from(document.querySelectorAll('.theme-option')),
  confirmDialog: document.getElementById('confirm-disable-dialog'),
  confirmTitle: document.getElementById('confirm-title'),
  confirmBody: document.getElementById('confirm-body'),
  confirmHint: document.getElementById('confirm-hint'),
  confirmPauseBtn: document.getElementById('confirm-pause-btn'),
};

let currentSettings = null;
let currentProgress = null;
let currentCustomVisuals = {};
let selectedDays = new Set();
let tickIntervalId = null;
let scheduleFeedbackTimer = null;
let personaliseFeedbackTimer = null;

function applyThemeToDocument(theme) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.content = theme === 'light' || theme === 'dark' ? theme : 'light dark';
  }

  try {
    if (theme === 'light' || theme === 'dark') {
      localStorage.setItem(THEME_LOCAL_MIRROR_KEY, theme);
    } else {
      localStorage.removeItem(THEME_LOCAL_MIRROR_KEY);
    }
  } catch {
    // Ignore localStorage unavailability.
  }

  for (const btn of els.themeButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.theme === theme));
  }
}

function buildDayButtons() {
  els.daysGrid.textContent = '';
  for (const day of DAYS_OF_WEEK) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'day-btn';
    btn.dataset.day = String(day.id);
    btn.title = day.label;
    btn.setAttribute('aria-label', day.label);
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = day.short;

    btn.addEventListener('click', () => {
      if (selectedDays.has(day.id)) {
        selectedDays.delete(day.id);
      } else {
        selectedDays.add(day.id);
      }
      btn.setAttribute('aria-pressed', String(selectedDays.has(day.id)));
      setFeedback(els.scheduleFeedback, '', '');
    });

    els.daysGrid.appendChild(btn);
  }
}

function formatScheduleSummary(settings) {
  const days = settings.activeDays;
  let dayText = `${days.length} days`;
  if (days.length === 7) {
    dayText = 'Daily';
  } else if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) {
    dayText = 'Weekdays';
  } else if (days.length === 2 && days.includes(0) && days.includes(6)) {
    dayText = 'Weekends';
  }
  return `${dayText} · ${settings.startTime}–${settings.endTime}`;
}

function syncFormsFromSettings(settings) {
  els.startTime.value = settings.startTime;
  els.endTime.value = settings.endTime;
  els.pauseDuration.value = String(settings.pauseDurationMinutes || 10);
  selectedDays = new Set(settings.activeDays);

  for (const btn of els.daysGrid.querySelectorAll('.day-btn')) {
    const dayId = Number(btn.dataset.day);
    btn.setAttribute('aria-pressed', String(selectedDays.has(dayId)));
  }
  els.scheduleSummaryText.textContent = formatScheduleSummary(settings);

  const pauseMins = settings.pauseDurationMinutes || 10;
  els.pauseBtn.textContent = `Pause for ${pauseMins} min`;
  els.confirmHint.textContent = `Need a quick check instead? A ${pauseMins}-minute pause restores protection automatically.`;
  els.confirmPauseBtn.textContent = `Pause for ${pauseMins} min Instead`;

  // Personalisation fields
  els.prefName.value = settings.userName;
  els.prefP1.value = settings.priorities[0] || '';
  els.prefP2.value = settings.priorities[1] || '';
  els.prefP3.value = settings.priorities[2] || '';
  els.prefTone.value = settings.companionTone;
  els.prefFrequency.value = settings.reminderFrequency;
  els.prefSceneMode.value = settings.sceneMode || 'auto';
  els.prefCustomLabel.value = settings.customLabel || '';
  els.customVisualsBox.hidden = els.prefSceneMode.value !== 'custom';
  els.prefShowProgress.checked = settings.showProgress;
  els.personaliseSummaryText.textContent = `${settings.userName} · ${
    TONE_LABELS[settings.companionTone] || 'Balanced'
  }`;
  renderCustomVisualsStatus();

  // Personalise the deliberate confirmation dialog copy
  const prioritiesLine = settings.priorities.join(' · ');
  els.confirmTitle.textContent = `${settings.userName}, end focus protection?`;
  els.confirmBody.textContent = `You are currently inside your scheduled focus session. Remember what you are protecting: ${prioritiesLine}.`;
}

function setFeedback(el, message, tone = '', timerKind = 'schedule') {
  const clearExisting = () => {
    if (timerKind === 'schedule') clearTimeout(scheduleFeedbackTimer);
    else clearTimeout(personaliseFeedbackTimer);
  };
  clearExisting();

  el.textContent = message;
  if (tone) el.dataset.tone = tone;
  else delete el.dataset.tone;

  if (tone === 'success') {
    const id = setTimeout(() => {
      el.textContent = '';
      delete el.dataset.tone;
    }, 2400);
    if (timerKind === 'schedule') scheduleFeedbackTimer = id;
    else personaliseFeedbackTimer = id;
  }
}

function renderCustomVisualsStatus() {
  const hasBg = Boolean(currentCustomVisuals?.backgroundDataUrl);
  const hasEmblem = Boolean(currentCustomVisuals?.emblemDataUrl);
  els.bgUploadLabel.textContent = hasBg ? 'Background ✓' : 'Choose Background';
  els.emblemUploadLabel.textContent = hasEmblem ? 'Emblem ✓' : 'Choose Emblem';

  if (hasBg && hasEmblem) {
    els.customVisualsStatus.textContent = 'Custom background & emblem ready';
  } else if (hasBg) {
    els.customVisualsStatus.textContent = 'Custom background ready';
  } else if (hasEmblem) {
    els.customVisualsStatus.textContent = 'Custom emblem ready';
  } else {
    els.customVisualsStatus.textContent = 'Stored locally on this device';
  }
}

/**
 * Downscale a user-selected local image file on an offscreen canvas so it stays
 * crisp and lightweight inside chrome.storage.local (zero external uploads).
 */
async function compressImageFile(file, { maxDim, mimeType, quality }) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);
    return canvas.toDataURL(mimeType, quality);
  } finally {
    bitmap.close();
  }
}

function renderProgressStrip() {
  if (!currentSettings || !currentSettings.showProgress || !currentProgress) {
    els.progressStrip.hidden = true;
    return;
  }

  els.progressStrip.hidden = false;
  els.progressStripText.textContent = `${currentProgress.completedSessions} session${
    currentProgress.completedSessions === 1 ? '' : 's'
  } · ${currentProgress.currentStreak}d streak · ${currentProgress.protectedHours}h`;
}

function renderLiveState() {
  if (!currentSettings) return;

  const nowMs = Date.now();
  const state = evaluateFocusState(currentSettings, nowMs);

  els.masterToggle.checked = currentSettings.masterEnabled;
  els.masterToggle.setAttribute('aria-checked', String(currentSettings.masterEnabled));

  els.statusPill.dataset.mode = state.mode;
  els.windowLabel.textContent = `${currentSettings.startTime} – ${currentSettings.endTime}`;

  const pct = Math.round(state.progress * 100);
  els.progressFill.style.width = `${pct}%`;
  els.progressFill.dataset.mode = state.mode;
  els.progressBar.setAttribute('aria-valuenow', String(pct));
  els.progressPercent.textContent = `${pct}%`;

  const prioritiesSummary = currentSettings.priorities.join(' · ');
  let siteState = 'open';
  let siteLabel = 'Open';

  const totalSites = 3 + (currentSettings.customSites?.length || 0);
  const pauseMins = currentSettings.pauseDurationMinutes || 10;

  if (state.mode === MODES.ACTIVE) {
    els.statusPill.textContent = 'Focus Active';
    els.timerCaption.textContent = `Remaining until ${formatClockTime(state.sessionEndMs)}`;
    els.countdownValue.textContent = formatCountdown(state.remainingMs);
    els.heroSubtext.textContent = prioritiesSummary;
    els.pauseRow.hidden = false;
    els.pauseBtn.hidden = false;
    els.resumeBtn.hidden = true;
    els.sitesSummary.textContent = `${totalSites} blocked`;
    siteState = 'blocked';
    siteLabel = 'Blocked';
  } else if (state.mode === MODES.PAUSED) {
    els.statusPill.textContent = `Paused (${pauseMins} min)`;
    els.timerCaption.textContent = 'Temporary pause remaining';
    els.countdownValue.textContent = formatCountdown(state.pauseRemainingMs, {
      compactUnderHour: true,
    });
    els.heroSubtext.textContent = `Resumes automatically at ${formatClockTime(state.pauseUntil)}`;
    els.pauseRow.hidden = false;
    els.pauseBtn.hidden = true;
    els.resumeBtn.hidden = false;
    els.sitesSummary.textContent = 'Temporarily open';
    siteState = 'paused';
    siteLabel = 'Paused';
  } else if (state.mode === MODES.INACTIVE) {
    els.statusPill.textContent = 'Outside Focus Hours';
    els.timerCaption.textContent = state.nextSessionStartMs
      ? `Next session at ${formatClockTime(state.nextSessionStartMs)}`
      : 'No upcoming session';
    els.countdownValue.textContent = state.nextSessionStartMs
      ? formatCountdown(state.remainingMs)
      : '--:--:--';
    els.heroSubtext.textContent = 'All restricted sites are accessible';
    els.progressPercent.textContent = 'Idle';
    els.pauseRow.hidden = true;
    els.sitesSummary.textContent = `${totalSites} open`;
    siteState = 'open';
    siteLabel = 'Open';
  } else {
    els.statusPill.textContent = 'Protection Off';
    els.timerCaption.textContent = 'Focus Mode disabled';
    els.countdownValue.textContent = 'Off';
    els.heroSubtext.textContent = 'Toggle on to resume scheduled protection';
    els.progressPercent.textContent = 'Off';
    els.pauseRow.hidden = true;
    els.sitesSummary.textContent = 'Unrestricted';
    siteState = 'open';
    siteLabel = 'Open';
  }

  for (const badge of els.sitesList.querySelectorAll('.site-badge')) {
    badge.dataset.state = siteState;
    badge.textContent = siteLabel;
  }

  renderCustomSitesList(siteState, siteLabel);

  renderProgressStrip();

  if (
    (state.mode === MODES.ACTIVE && state.remainingMs === 0) ||
    (state.mode === MODES.PAUSED && state.pauseRemainingMs === 0)
  ) {
    void syncFromServiceWorker();
  }
}

function renderCustomSitesList(siteState, siteLabel) {
  const customSites = currentSettings?.customSites || [];
  els.customSitesList.hidden = customSites.length === 0;
  els.customSitesList.textContent = '';

  for (const domain of customSites) {
    const li = document.createElement('li');
    li.className = 'site-row';

    const info = document.createElement('div');
    info.className = 'site-info';
    const name = document.createElement('span');
    name.className = 'site-name';
    name.textContent = domain;
    const sub = document.createElement('span');
    sub.className = 'site-domains';
    sub.textContent = 'Custom website';
    info.append(name, sub);

    const actions = document.createElement('div');
    actions.className = 'site-row-actions';
    const badge = document.createElement('span');
    badge.className = 'site-badge';
    badge.dataset.state = siteState;
    badge.textContent = siteLabel;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-site-btn';
    removeBtn.title = `Remove ${domain}`;
    removeBtn.setAttribute('aria-label', `Remove ${domain}`);
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', async () => {
      try {
        await sendAction({ type: MESSAGE_TYPES.REMOVE_CUSTOM_SITE, domain });
        await chrome.permissions.remove({ origins: [`*://*.${domain}/*`] }).catch(() => {});
        showCustomSiteFeedback(`Removed ${domain}.`, 'success');
      } catch (err) {
        showCustomSiteFeedback(err.message || 'Could not remove website.', 'error');
      }
    });

    actions.append(badge, removeBtn);
    li.append(info, actions);
    els.customSitesList.appendChild(li);
  }
}

function showCustomSiteFeedback(message, tone = '') {
  els.customSiteFeedback.hidden = !message;
  setFeedback(els.customSiteFeedback, message, tone, 'personalise');
  if (tone === 'success') {
    setTimeout(() => {
      els.customSiteFeedback.hidden = true;
    }, 2400);
  }
}

async function sendAction(payload) {
  const response = await chrome.runtime.sendMessage(payload);
  if (!response?.ok) {
    throw new Error(response?.error || 'Action failed.');
  }
  currentSettings = normaliseSettings(response.settings);
  if (response.progressSummary) {
    currentProgress = response.progressSummary;
  }
  applyThemeToDocument(currentSettings.theme);
  syncFormsFromSettings(currentSettings);
  renderLiveState();
  return response;
}

async function syncFromServiceWorker() {
  try {
    await sendAction({ type: MESSAGE_TYPES.SYNC_STATE });
  } catch (err) {
    console.warn('[Focus Mode] Popup sync fallback to storage:', err);
    const stored = await chrome.storage.local.get([STORAGE_KEY, PROGRESS_STORAGE_KEY]);
    currentSettings = normaliseSettings(stored[STORAGE_KEY]);
    currentProgress = summariseProgress(stored[PROGRESS_STORAGE_KEY], Date.now());
    applyThemeToDocument(currentSettings.theme);
    syncFormsFromSettings(currentSettings);
    renderLiveState();
  }
}

function wireEvents() {
  els.masterToggle.addEventListener('change', async () => {
    const wantsEnabled = els.masterToggle.checked;

    if (!wantsEnabled && currentSettings) {
      const liveState = evaluateFocusState(currentSettings, Date.now());
      if (liveState.mode === MODES.ACTIVE) {
        els.masterToggle.checked = true;
        els.confirmDialog.showModal();
        return;
      }
    }

    try {
      await sendAction({
        type: MESSAGE_TYPES.SET_MASTER_ENABLED,
        enabled: wantsEnabled,
      });
    } catch (err) {
      console.error('[Focus Mode] Failed toggling master switch:', err);
      renderLiveState();
    }
  });

  els.confirmDialog.addEventListener('close', async () => {
    const choice = els.confirmDialog.returnValue;
    els.confirmDialog.returnValue = '';

    if (choice === 'disable') {
      try {
        await sendAction({
          type: MESSAGE_TYPES.SET_MASTER_ENABLED,
          enabled: false,
        });
      } catch (err) {
        console.error('[Focus Mode] Failed disabling protection:', err);
        renderLiveState();
      }
    } else if (choice === 'pause') {
      try {
        await sendAction({ type: MESSAGE_TYPES.START_PAUSE });
      } catch (err) {
        console.error('[Focus Mode] Failed starting pause from dialog:', err);
        renderLiveState();
      }
    } else {
      renderLiveState();
    }
  });

  els.pauseBtn.addEventListener('click', async () => {
    try {
      await sendAction({ type: MESSAGE_TYPES.START_PAUSE });
    } catch (err) {
      console.error('[Focus Mode] Failed to pause:', err);
    }
  });

  els.resumeBtn.addEventListener('click', async () => {
    try {
      await sendAction({ type: MESSAGE_TYPES.CANCEL_PAUSE });
    } catch (err) {
      console.error('[Focus Mode] Failed to resume:', err);
    }
  });

  els.scheduleForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const startTime = els.startTime.value;
    const endTime = els.endTime.value;
    const activeDays = [...selectedDays];

    const validation = validateSchedule({ startTime, endTime, activeDays });
    if (!validation.valid) {
      setFeedback(els.scheduleFeedback, validation.error, 'error', 'schedule');
      return;
    }

    try {
      await sendAction({
        type: MESSAGE_TYPES.UPDATE_SCHEDULE,
        startTime,
        endTime,
        activeDays: validation.cleanDays,
        pauseDurationMinutes: Number(els.pauseDuration.value) || 10,
      });
      setFeedback(els.scheduleFeedback, 'Schedule saved.', 'success', 'schedule');
    } catch (err) {
      setFeedback(els.scheduleFeedback, err.message || 'Could not save schedule.', 'error', 'schedule');
    }
  });

  // Add custom website: request optional host permission synchronously in user gesture first
  els.customSiteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const parsed = parseCustomDomain(els.customSiteInput.value);
    if (!parsed.valid) {
      showCustomSiteFeedback(parsed.error, 'error');
      return;
    }

    const originPattern = `*://*.${parsed.domain}/*`;
    const permPromise = chrome.permissions.request({ origins: [originPattern] });

    (async () => {
      try {
        const granted = await permPromise;
        if (!granted) {
          showCustomSiteFeedback('Site permission is required to redirect that domain.', 'error');
          return;
        }
        await sendAction({
          type: MESSAGE_TYPES.ADD_CUSTOM_SITE,
          domain: parsed.domain,
        });
        els.customSiteInput.value = '';
        showCustomSiteFeedback(`Added ${parsed.domain}.`, 'success');
      } catch (err) {
        showCustomSiteFeedback(err.message || 'Could not add website.', 'error');
      }
    })();
  });

  els.personaliseForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const priorities = [els.prefP1.value, els.prefP2.value, els.prefP3.value]
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await sendAction({
        type: MESSAGE_TYPES.UPDATE_PERSONALISATION,
        userName: els.prefName.value.trim() || 'Abod',
        priorities,
        companionTone: els.prefTone.value,
        reminderFrequency: els.prefFrequency.value,
        sceneMode: els.prefSceneMode.value,
        customLabel: els.prefCustomLabel.value.trim(),
        showProgress: els.prefShowProgress.checked,
      });
      setFeedback(els.personaliseFeedback, 'Preferences saved.', 'success', 'personalise');
    } catch (err) {
      setFeedback(
        els.personaliseFeedback,
        err.message || 'Could not save preferences.',
        'error',
        'personalise'
      );
    }
  });

  els.prefSceneMode.addEventListener('change', () => {
    els.customVisualsBox.hidden = els.prefSceneMode.value !== 'custom';
  });

  els.prefBgFile.addEventListener('change', async () => {
    const file = els.prefBgFile.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxDim: 1600,
        mimeType: 'image/webp',
        quality: 0.8,
      });
      currentCustomVisuals = { ...currentCustomVisuals, backgroundDataUrl: dataUrl };
      await chrome.storage.local.set({ [CUSTOM_VISUALS_STORAGE_KEY]: currentCustomVisuals });
      renderCustomVisualsStatus();
      setFeedback(els.personaliseFeedback, 'Custom background saved locally.', 'success', 'personalise');
    } catch (err) {
      setFeedback(els.personaliseFeedback, 'Could not read image file.', 'error', 'personalise');
      console.error('[Focus Mode] Background image upload error:', err);
    } finally {
      els.prefBgFile.value = '';
    }
  });

  els.prefEmblemFile.addEventListener('change', async () => {
    const file = els.prefEmblemFile.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxDim: 160,
        mimeType: 'image/webp',
        quality: 0.9,
      });
      currentCustomVisuals = { ...currentCustomVisuals, emblemDataUrl: dataUrl };
      await chrome.storage.local.set({ [CUSTOM_VISUALS_STORAGE_KEY]: currentCustomVisuals });
      renderCustomVisualsStatus();
      setFeedback(els.personaliseFeedback, 'Custom emblem saved locally.', 'success', 'personalise');
    } catch (err) {
      setFeedback(els.personaliseFeedback, 'Could not read emblem file.', 'error', 'personalise');
      console.error('[Focus Mode] Emblem image upload error:', err);
    } finally {
      els.prefEmblemFile.value = '';
    }
  });

  els.resetVisualsBtn.addEventListener('click', async () => {
    currentCustomVisuals = {};
    await chrome.storage.local.remove(CUSTOM_VISUALS_STORAGE_KEY);
    renderCustomVisualsStatus();
    setFeedback(els.personaliseFeedback, 'Custom images cleared.', 'success', 'personalise');
  });

  for (const btn of els.themeButtons) {
    btn.addEventListener('click', async () => {
      const theme = btn.dataset.theme;
      applyThemeToDocument(theme);
      try {
        await sendAction({ type: MESSAGE_TYPES.SET_THEME, theme });
      } catch (err) {
        console.error('[Focus Mode] Failed updating theme:', err);
      }
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes[STORAGE_KEY]?.newValue) {
      currentSettings = normaliseSettings(changes[STORAGE_KEY].newValue);
      applyThemeToDocument(currentSettings.theme);
      syncFormsFromSettings(currentSettings);
    }
    if (changes[PROGRESS_STORAGE_KEY]?.newValue) {
      currentProgress = summariseProgress(changes[PROGRESS_STORAGE_KEY].newValue, Date.now());
    }
    renderLiveState();
  });
}

async function init() {
  buildDayButtons();
  wireEvents();
  const visStored = await chrome.storage.local.get(CUSTOM_VISUALS_STORAGE_KEY);
  currentCustomVisuals = visStored[CUSTOM_VISUALS_STORAGE_KEY] || {};
  await syncFromServiceWorker();

  tickIntervalId = window.setInterval(renderLiveState, 1000);
  window.addEventListener('unload', () => {
    if (tickIntervalId !== null) {
      window.clearInterval(tickIntervalId);
    }
  });
}

void init();
