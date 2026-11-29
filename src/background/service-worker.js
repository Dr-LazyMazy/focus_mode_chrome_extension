/**
 * Focus Mode — Manifest V3 Background Service Worker (stateless, event-driven).
 *
 * Responsibilities:
 *  - Reconcile static declarativeNetRequest ruleset state from wall-clock timestamps.
 *  - Schedule a single one-shot chrome.alarms boundary (no polling, no keep-alive).
 *  - Perform a one-shot sweep of already-open restricted tabs ONLY when restrictions activate.
 *  - Passively update local protected-focus progress when scheduled sessions complete.
 *  - Handle settings, personalisation, pause, and companion messages from popup & blocked pages.
 */

import {
  ALARMS,
  CUSTOM_RULE_ID_BASE,
  MAX_CUSTOM_SITES,
  MESSAGE_TYPES,
  MODES,
  PROGRESS_STORAGE_KEY,
  RULESET_ID,
  SITES,
  STORAGE_KEY,
  VALID_FREQUENCIES,
  VALID_PAUSE_MINUTES,
  VALID_SCENE_MODES,
  VALID_THEMES,
  VALID_TONES,
} from '../shared/constants.js';
import { selectCompanionReminder } from '../shared/companion.js';
import {
  normaliseProgress,
  reconcileSessionProgress,
  recordBlockedAttempt,
  summariseProgress,
} from '../shared/progress.js';
import {
  evaluateFocusState,
  formatClockTime,
  normaliseSettings,
  parseCustomDomain,
  sanitisePriorities,
  validateSchedule,
} from '../shared/schedule.js';

/** Serialise concurrent reconcile/mutation operations within a single SW wakeup. */
let taskQueue = Promise.resolve();

function enqueue(fn) {
  const next = taskQueue.then(fn, fn);
  taskQueue = next.catch(() => {});
  return next;
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const raw = stored[STORAGE_KEY];
  const settings = normaliseSettings(raw);
  if (!raw) {
    await chrome.storage.local.set({ [STORAGE_KEY]: settings });
  }
  return settings;
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ [STORAGE_KEY]: settings });
}

async function loadProgress(nowMs = Date.now()) {
  const stored = await chrome.storage.local.get(PROGRESS_STORAGE_KEY);
  return normaliseProgress(stored[PROGRESS_STORAGE_KEY], nowMs);
}

async function saveProgress(progress) {
  await chrome.storage.local.set({ [PROGRESS_STORAGE_KEY]: progress });
}

/**
 * Enable or disable the static DNR blocking ruleset only when its state differs.
 */
async function syncRuleset(shouldBlock) {
  const enabledRulesets = await chrome.declarativeNetRequest.getEnabledRulesets();
  const wasBlocking = enabledRulesets.includes(RULESET_ID);

  if (shouldBlock === wasBlocking) {
    return { wasBlocking, changed: false };
  }

  if (shouldBlock) {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: [RULESET_ID],
    });
  } else {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      disableRulesetIds: [RULESET_ID],
    });
  }

  return { wasBlocking, changed: true };
}

/**
 * Synchronise dynamic DNR redirect rules for user-added custom websites.
 * Only active while Focus Mode is actively blocking.
 */
async function syncCustomSiteRules(shouldBlock, customSites) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const existingCustom = existing.filter((r) => r.id >= CUSTOM_RULE_ID_BASE);
  const desiredDomains = shouldBlock ? customSites : [];

  const existingDomains = existingCustom.map((r) => r.condition?.requestDomains?.[0] || '');
  if (
    existingDomains.length === desiredDomains.length &&
    existingDomains.every((d, i) => d === desiredDomains[i])
  ) {
    return;
  }

  const removeRuleIds = existingCustom.map((r) => r.id);
  const addRules = desiredDomains.map((domain, idx) => ({
    id: CUSTOM_RULE_ID_BASE + idx,
    priority: 1,
    action: {
      type: 'redirect',
      redirect: {
        extensionPath: `/src/blocked/custom.html?domain=${encodeURIComponent(domain)}`,
      },
    },
    condition: {
      requestDomains: [domain],
      resourceTypes: ['main_frame'],
    },
  }));

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules,
  });
}

/**
 * Schedule a single one-shot alarm for the next relevant state boundary.
 */
async function syncAlarms(state, nowMs) {
  await chrome.alarms.clearAll();

  if (!state.nextTransitionMs || state.mode === MODES.OFF) {
    return;
  }

  const when = Math.max(nowMs + 1000, state.nextTransitionMs);

  const alarmName =
    state.mode === MODES.PAUSED &&
    state.pauseUntil &&
    state.sessionEndMs &&
    state.pauseUntil < state.sessionEndMs
      ? ALARMS.PAUSE_EXPIRY
      : ALARMS.FOCUS_TRANSITION;

  await chrome.alarms.create(alarmName, { when });
}

/**
 * Update the subtle toolbar action badge to reflect live focus status.
 */
async function syncActionBadge(state) {
  try {
    if (state.mode === MODES.ACTIVE) {
      await chrome.action.setBadgeText({ text: 'ON' });
      await chrome.action.setBadgeBackgroundColor({ color: '#B85D3B' });
      if (chrome.action.setBadgeTextColor) {
        await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
      }
      await chrome.action.setTitle({ title: 'Focus Mode — Active' });
    } else if (state.mode === MODES.PAUSED) {
      await chrome.action.setBadgeText({ text: 'II' });
      await chrome.action.setBadgeBackgroundColor({ color: '#B06B17' });
      if (chrome.action.setBadgeTextColor) {
        await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
      }
      await chrome.action.setTitle({ title: 'Focus Mode — Paused (10 min)' });
    } else if (state.mode === MODES.INACTIVE) {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({ title: 'Focus Mode — Outside Focus Hours' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({ title: 'Focus Mode — Off' });
    }
  } catch (err) {
    console.warn('[Focus Mode] Failed to update action badge:', err);
  }
}

/**
 * One-shot sweep of already-open restricted tabs using scoped host_permissions
 * (and any user-granted optional host permissions for custom sites).
 */
async function redirectExistingRestrictedTabs(customSites = []) {
  let redirectedCount = 0;

  const targets = [
    ...SITES.map((s) => ({
      id: s.id,
      blockedUrl: chrome.runtime.getURL(s.blockedPath),
      matchPatterns: s.matchPatterns,
    })),
    ...customSites.map((domain) => ({
      id: domain,
      blockedUrl: chrome.runtime.getURL(
        `src/blocked/custom.html?domain=${encodeURIComponent(domain)}`
      ),
      matchPatterns: [`*://*.${domain}/*`],
    })),
  ];

  for (const target of targets) {
    let matchingTabs = [];

    try {
      matchingTabs = await chrome.tabs.query({ url: target.matchPatterns });
    } catch (err) {
      console.warn(`[Focus Mode] Failed to query tabs for ${target.id}:`, err);
      continue;
    }

    for (const tab of matchingTabs) {
      if (typeof tab.id !== 'number') continue;
      if (tab.url && tab.url.startsWith(target.blockedUrl)) continue;
      try {
        await chrome.tabs.update(tab.id, { url: target.blockedUrl });
        redirectedCount += 1;
      } catch (err) {
        console.warn(`[Focus Mode] Could not redirect tab ${tab.id}:`, err);
      }
    }
  }

  return redirectedCount;
}

/**
 * Core idempotent state reconciliation routine.
 */
async function reconcileState({ sweepTabsOnActivation = false, forceSweepIfActive = false } = {}) {
  const nowMs = Date.now();
  let settings = await loadSettings();
  let state = evaluateFocusState(settings, nowMs);

  // Clean up expired or irrelevant pause timestamps in persistent storage.
  if (
    settings.pauseUntil !== null &&
    (!settings.masterEnabled ||
      state.mode === MODES.INACTIVE ||
      settings.pauseUntil <= nowMs)
  ) {
    settings = { ...settings, pauseUntil: null };
    await saveSettings(settings);
    state = evaluateFocusState(settings, nowMs);
  }

  const { wasBlocking } = await syncRuleset(state.isBlocking);
  await syncCustomSiteRules(state.isBlocking, settings.customSites);
  await syncAlarms(state, nowMs);
  await syncActionBadge(state);

  // Passively reconcile local protected-focus session completion (zero extra alarms)
  const rawProgress = await loadProgress(nowMs);
  const { progress, changed } = reconcileSessionProgress(rawProgress, settings, state, nowMs);
  if (changed) {
    await saveProgress(progress);
  }

  let redirectedTabs = 0;
  if (state.isBlocking && (forceSweepIfActive || (sweepTabsOnActivation && !wasBlocking))) {
    redirectedTabs = await redirectExistingRestrictedTabs(settings.customSites);
  }

  return {
    settings,
    state,
    progressSummary: summariseProgress(progress, nowMs),
    redirectedTabs,
  };
}

/* --------------------------------------------------------------------------
 * Top-level synchronous MV3 event listener registration
 * -------------------------------------------------------------------------- */

chrome.runtime.onInstalled.addListener(() => {
  enqueue(async () => {
    await reconcileState({ forceSweepIfActive: true });
  });
});

chrome.runtime.onStartup.addListener(() => {
  enqueue(async () => {
    await reconcileState({ forceSweepIfActive: true });
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (
    alarm.name === ALARMS.FOCUS_TRANSITION ||
    alarm.name === ALARMS.PAUSE_EXPIRY
  ) {
    enqueue(async () => {
      await reconcileState({ sweepTabsOnActivation: true });
    });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  enqueue(async () => {
    try {
      switch (message.type) {
        case MESSAGE_TYPES.SYNC_STATE: {
          const result = await reconcileState({ sweepTabsOnActivation: true });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.RECORD_BLOCKED_VISIT: {
          const nowMs = Date.now();
          const result = await reconcileState({ sweepTabsOnActivation: true });
          const siteId = typeof message.siteId === 'string' ? message.siteId : 'youtube';
          const siteName = typeof message.siteName === 'string' ? message.siteName : 'This site';

          let progress = await loadProgress(nowMs);
          if (result.state.mode === MODES.ACTIVE) {
            progress = recordBlockedAttempt(progress, siteId, nowMs);
          }

          const reminder = selectCompanionReminder({
            settings: result.settings,
            siteId,
            siteName,
            attemptCount: Math.max(1, progress.dailyAttempts.total),
            remainingMs: result.state.remainingMs,
            endClock: formatClockTime(result.state.sessionEndMs) || result.settings.endTime,
            recentIds: progress.recentReminderIds,
          });

          progress.recentReminderIds = reminder.recentIds;
          await saveProgress(progress);

          sendResponse({
            ok: true,
            settings: result.settings,
            state: result.state,
            progressSummary: summariseProgress(progress, nowMs),
            reminder: {
              id: reminder.id,
              tier: reminder.tier,
              lead: reminder.lead,
              emphasis: reminder.emphasis,
              note: reminder.note,
            },
          });
          break;
        }

        case MESSAGE_TYPES.SET_MASTER_ENABLED: {
          const enabled = Boolean(message.enabled);
          const current = await loadSettings();
          const updated = {
            ...current,
            masterEnabled: enabled,
            pauseUntil: null,
          };
          await saveSettings(updated);
          const result = await reconcileState({ sweepTabsOnActivation: true });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.UPDATE_SCHEDULE: {
          const validation = validateSchedule({
            startTime: message.startTime,
            endTime: message.endTime,
            activeDays: message.activeDays,
          });
          if (!validation.valid) {
            sendResponse({ ok: false, error: validation.error });
            break;
          }
          const current = await loadSettings();
          const pauseMins = VALID_PAUSE_MINUTES.includes(Number(message.pauseDurationMinutes))
            ? Number(message.pauseDurationMinutes)
            : current.pauseDurationMinutes;
          const updated = {
            ...current,
            startTime: message.startTime.trim(),
            endTime: message.endTime.trim(),
            activeDays: validation.cleanDays,
            pauseDurationMinutes: pauseMins,
          };
          await saveSettings(updated);
          const result = await reconcileState({ sweepTabsOnActivation: true });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.ADD_CUSTOM_SITE: {
          const parsed = parseCustomDomain(message.domain);
          if (!parsed.valid) {
            sendResponse({ ok: false, error: parsed.error });
            break;
          }
          const current = await loadSettings();
          if (current.customSites.includes(parsed.domain)) {
            sendResponse({ ok: false, error: `${parsed.domain} is already in your list.` });
            break;
          }
          if (current.customSites.length >= MAX_CUSTOM_SITES) {
            sendResponse({
              ok: false,
              error: `You can add up to ${MAX_CUSTOM_SITES} custom websites.`,
            });
            break;
          }
          const updated = {
            ...current,
            customSites: [...current.customSites, parsed.domain],
          };
          await saveSettings(updated);
          const result = await reconcileState({ forceSweepIfActive: true });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.REMOVE_CUSTOM_SITE: {
          const target = typeof message.domain === 'string' ? message.domain.trim().toLowerCase() : '';
          const current = await loadSettings();
          const updated = {
            ...current,
            customSites: current.customSites.filter((d) => d !== target),
          };
          await saveSettings(updated);
          const result = await reconcileState({ sweepTabsOnActivation: false });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.UPDATE_PERSONALISATION: {
          const current = await loadSettings();
          const rawName = typeof message.userName === 'string' ? message.userName.trim().slice(0, 32) : '';
          const updated = {
            ...current,
            userName: rawName || 'Abod',
            priorities: sanitisePriorities(message.priorities),
            companionTone: VALID_TONES.includes(message.companionTone)
              ? message.companionTone
              : current.companionTone,
            reminderFrequency: VALID_FREQUENCIES.includes(message.reminderFrequency)
              ? message.reminderFrequency
              : current.reminderFrequency,
            sceneMode: VALID_SCENE_MODES.includes(message.sceneMode)
              ? message.sceneMode
              : current.sceneMode,
            customLabel:
              typeof message.customLabel === 'string'
                ? message.customLabel.trim().slice(0, 40)
                : current.customLabel,
            showProgress:
              typeof message.showProgress === 'boolean'
                ? message.showProgress
                : current.showProgress,
          };
          await saveSettings(updated);
          const result = await reconcileState({ sweepTabsOnActivation: false });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.START_PAUSE: {
          const current = await loadSettings();
          const nowMs = Date.now();
          const currentState = evaluateFocusState(current, nowMs);

          if (!current.masterEnabled || !currentState.inScheduleWindow) {
            sendResponse({
              ok: false,
              error: 'Temporary pause is only available during an active focus session.',
            });
            break;
          }

          const pauseMs = (current.pauseDurationMinutes || 10) * 60 * 1000;
          const updated = {
            ...current,
            pauseUntil: nowMs + pauseMs,
          };
          await saveSettings(updated);

          // Deduct planned pause duration from active session's net protected time
          const progress = await loadProgress(nowMs);
          if (progress.activeSession) {
            progress.activeSession.pausedMs =
              (progress.activeSession.pausedMs || 0) + pauseMs;
            await saveProgress(progress);
          }

          const result = await reconcileState({ sweepTabsOnActivation: false });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.CANCEL_PAUSE: {
          const nowMs = Date.now();
          const current = await loadSettings();
          const pauseMs = (current.pauseDurationMinutes || 10) * 60 * 1000;

          // Refund unused pause time back to active session's net protected time
          if (typeof current.pauseUntil === 'number' && current.pauseUntil > nowMs) {
            const unusedMs = Math.min(pauseMs, current.pauseUntil - nowMs);
            const progress = await loadProgress(nowMs);
            if (progress.activeSession) {
              progress.activeSession.pausedMs = Math.max(
                0,
                (progress.activeSession.pausedMs || 0) - unusedMs
              );
              await saveProgress(progress);
            }
          }

          const updated = {
            ...current,
            pauseUntil: null,
          };
          await saveSettings(updated);
          const result = await reconcileState({ sweepTabsOnActivation: true });
          sendResponse({ ok: true, ...result });
          break;
        }

        case MESSAGE_TYPES.SET_THEME: {
          const nextTheme = VALID_THEMES.includes(message.theme) ? message.theme : 'system';
          const current = await loadSettings();
          const updated = {
            ...current,
            theme: nextTheme,
          };
          await saveSettings(updated);
          const nowMs = Date.now();
          const state = evaluateFocusState(updated, nowMs);
          const progress = await loadProgress(nowMs);
          sendResponse({
            ok: true,
            settings: updated,
            state,
            progressSummary: summariseProgress(progress, nowMs),
          });
          break;
        }

        default:
          sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
      }
    } catch (err) {
      console.error('[Focus Mode] Message handling error:', err);
      sendResponse({ ok: false, error: err?.message || 'Unexpected error.' });
    }
  });

  return true;
});
