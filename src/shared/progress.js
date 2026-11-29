/**
 * Focus Mode — Lightweight Local Protected Focus Progress & Milestones.
 *
 * Strictly distinguishes PROTECTED TIME from verified study time.
 * Stores minimal local aggregates in chrome.storage.local (no browsing history, no URLs).
 */

const MAX_DATES_RETAINED = 90;

export const MILESTONES = Object.freeze([
  {
    id: 'first-day',
    code: '01',
    title: 'First Protected Day',
    detail: '1 completed focus session',
    check: (p) => p.completedSessions >= 1,
  },
  {
    id: 'three-day-rhythm',
    code: '02',
    title: 'Three-Day Rhythm',
    detail: '3-day consistency streak',
    check: (p, streak) => streak >= 3 || p.longestStreak >= 3,
  },
  {
    id: 'full-week',
    code: '03',
    title: 'Full Week Protected',
    detail: '7-day consistency streak',
    check: (p, streak) => streak >= 7 || p.longestStreak >= 7,
  },
  {
    id: '25-hours',
    code: '04',
    title: '25 Protected Hours',
    detail: '1,500+ protected minutes',
    check: (p) => p.protectedMinutes >= 1500,
  },
  {
    id: '100-hours',
    code: '05',
    title: '100 Protected Hours',
    detail: '6,000+ protected minutes',
    check: (p) => p.protectedMinutes >= 6000,
  },
]);

export function getLocalDateKey(timestampMs = Date.now()) {
  const d = new Date(timestampMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDefaultProgress(nowMs = Date.now()) {
  return {
    completedSessions: 0,
    protectedMinutes: 0,
    completedDates: [],
    longestStreak: 0,
    lastCreditedSessionEndMs: null,
    activeSession: null, // { startMs, endMs, pausedMs }
    dailyAttempts: {
      date: getLocalDateKey(nowMs),
      total: 0,
      bySite: { youtube: 0, linkedin: 0, amazon: 0 },
    },
    recentReminderIds: [],
  };
}

export function normaliseProgress(raw, nowMs = Date.now()) {
  const base = createDefaultProgress(nowMs);
  if (!raw || typeof raw !== 'object') return base;

  const todayKey = getLocalDateKey(nowMs);
  const rawAttempts = raw.dailyAttempts && typeof raw.dailyAttempts === 'object' ? raw.dailyAttempts : null;
  const sameDay = rawAttempts?.date === todayKey;

  return {
    completedSessions: Number.isInteger(raw.completedSessions) && raw.completedSessions >= 0
      ? raw.completedSessions
      : 0,
    protectedMinutes: typeof raw.protectedMinutes === 'number' && Number.isFinite(raw.protectedMinutes) && raw.protectedMinutes >= 0
      ? Math.round(raw.protectedMinutes)
      : 0,
    completedDates: Array.isArray(raw.completedDates)
      ? [...new Set(raw.completedDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))]
          .sort()
          .slice(-MAX_DATES_RETAINED)
      : [],
    longestStreak: Number.isInteger(raw.longestStreak) && raw.longestStreak >= 0
      ? raw.longestStreak
      : 0,
    lastCreditedSessionEndMs:
      typeof raw.lastCreditedSessionEndMs === 'number' && Number.isFinite(raw.lastCreditedSessionEndMs)
        ? raw.lastCreditedSessionEndMs
        : null,
    activeSession:
      raw.activeSession &&
      typeof raw.activeSession.startMs === 'number' &&
      typeof raw.activeSession.endMs === 'number'
        ? {
            startMs: raw.activeSession.startMs,
            endMs: raw.activeSession.endMs,
            pausedMs: typeof raw.activeSession.pausedMs === 'number' ? raw.activeSession.pausedMs : 0,
          }
        : null,
    dailyAttempts: sameDay
      ? {
          date: todayKey,
          total: Number.isInteger(rawAttempts.total) && rawAttempts.total >= 0 ? rawAttempts.total : 0,
          bySite: {
            youtube: Number(rawAttempts.bySite?.youtube) || 0,
            linkedin: Number(rawAttempts.bySite?.linkedin) || 0,
            amazon: Number(rawAttempts.bySite?.amazon) || 0,
          },
        }
      : base.dailyAttempts,
    recentReminderIds: Array.isArray(raw.recentReminderIds)
      ? raw.recentReminderIds.filter((id) => typeof id === 'string').slice(-8)
      : [],
  };
}

/**
 * Compute consecutive-day streak ending today or yesterday (so morning before 20:00 keeps streak alive).
 */
export function computeCurrentStreak(completedDates, nowMs = Date.now()) {
  if (!Array.isArray(completedDates) || completedDates.length === 0) return 0;
  const dateSet = new Set(completedDates);
  const today = new Date(nowMs);

  const keyForOffset = (daysBack) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysBack);
    return getLocalDateKey(d.getTime());
  };

  let offset = dateSet.has(keyForOffset(0)) ? 0 : dateSet.has(keyForOffset(1)) ? 1 : -1;
  if (offset === -1) return 0;

  let streak = 0;
  while (dateSet.has(keyForOffset(offset))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}

/**
 * Passively reconcile active session tracking and credit completed sessions without extra alarms.
 * Idempotent: a session end timestamp is credited at most once.
 */
export function reconcileSessionProgress(rawProgress, settings, state, nowMs = Date.now()) {
  const progress = normaliseProgress(rawProgress, nowMs);
  let changed = false;

  // 1. If a tracked session has now ended cleanly while masterEnabled stayed ON, credit it once.
  if (
    progress.activeSession &&
    nowMs >= progress.activeSession.endMs &&
    settings.masterEnabled &&
    progress.lastCreditedSessionEndMs !== progress.activeSession.endMs
  ) {
    const netMs = Math.max(
      0,
      progress.activeSession.endMs -
        progress.activeSession.startMs -
        (progress.activeSession.pausedMs || 0)
    );
    const creditedMins = Math.round(netMs / 60000);
    const endDateKey = getLocalDateKey(progress.activeSession.endMs - 1000);

    progress.completedSessions += 1;
    progress.protectedMinutes += creditedMins;
    progress.lastCreditedSessionEndMs = progress.activeSession.endMs;
    if (!progress.completedDates.includes(endDateKey)) {
      progress.completedDates = [...progress.completedDates, endDateKey]
        .sort()
        .slice(-MAX_DATES_RETAINED);
    }
    const streak = computeCurrentStreak(progress.completedDates, nowMs);
    if (streak > progress.longestStreak) {
      progress.longestStreak = streak;
    }
    progress.activeSession = null;
    changed = true;
  }

  // 2. If masterEnabled was turned OFF, clear active session without crediting it.
  if (!settings.masterEnabled && progress.activeSession) {
    progress.activeSession = null;
    changed = true;
  }

  // 3. If currently inside an active focus window, ensure activeSession is tracked.
  if (settings.masterEnabled && state.inScheduleWindow && state.sessionStartMs && state.sessionEndMs) {
    if (
      !progress.activeSession ||
      progress.activeSession.endMs !== state.sessionEndMs
    ) {
      progress.activeSession = {
        startMs: state.sessionStartMs,
        endMs: state.sessionEndMs,
        pausedMs: 0,
      };
      changed = true;
    }
  } else if (progress.activeSession && nowMs < progress.activeSession.endMs && !state.inScheduleWindow) {
    // Schedule was edited so current time is no longer inside the tracked window.
    progress.activeSession = null;
    changed = true;
  }

  return { progress, changed };
}

/**
 * Increment local daily attempt count when a blocked page opens during active focus.
 */
export function recordBlockedAttempt(rawProgress, siteId, nowMs = Date.now()) {
  const progress = normaliseProgress(rawProgress, nowMs);
  progress.dailyAttempts.total += 1;
  if (siteId && Object.hasOwn(progress.dailyAttempts.bySite, siteId)) {
    progress.dailyAttempts.bySite[siteId] += 1;
  }
  return progress;
}

/**
 * Produce UI-ready summary metrics and milestone states.
 */
export function summariseProgress(rawProgress, nowMs = Date.now()) {
  const progress = normaliseProgress(rawProgress, nowMs);
  const currentStreak = computeCurrentStreak(progress.completedDates, nowMs);

  // Days protected in the trailing 7 calendar days
  const dateSet = new Set(progress.completedDates);
  const today = new Date(nowMs);
  let last7Days = 0;
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    if (dateSet.has(getLocalDateKey(d.getTime()))) last7Days += 1;
  }

  const protectedHours = Number((progress.protectedMinutes / 60).toFixed(1));
  const milestones = MILESTONES.map((m) => ({
    id: m.id,
    code: m.code,
    title: m.title,
    detail: m.detail,
    unlocked: m.check(progress, currentStreak),
  }));

  return {
    completedSessions: progress.completedSessions,
    protectedMinutes: progress.protectedMinutes,
    protectedHours,
    currentStreak,
    longestStreak: Math.max(progress.longestStreak, currentStreak),
    last7Days,
    dailyAttempts: progress.dailyAttempts,
    milestones,
    unlockedCount: milestones.filter((m) => m.unlocked).length,
  };
}
