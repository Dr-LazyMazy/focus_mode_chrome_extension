import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluateFocusState,
  formatCountdown,
  normaliseSettings,
  parseCustomDomain,
  parseTimeString,
  validateSchedule,
} from '../src/shared/schedule.js';
import {
  resolveEscalationTier,
  selectCompanionReminder,
} from '../src/shared/companion.js';
import {
  computeCurrentStreak,
  createDefaultProgress,
  reconcileSessionProgress,
  recordBlockedAttempt,
  summariseProgress,
} from '../src/shared/progress.js';
import { DEFAULT_SETTINGS, MODES, PAUSE_DURATION_MS } from '../src/shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const localTime = (year, month, day, hour, minute, second = 0) =>
  new Date(year, month - 1, day, hour, minute, second, 0).getTime();

test('manifest.json enforces least-privilege permissions and optional custom hosts', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'Focus Mode');
  assert.deepEqual(manifest.permissions, [
    'declarativeNetRequestWithHostAccess',
    'storage',
    'alarms',
  ]);
  assert.equal(manifest.permissions.includes('tabs'), false);
  assert.equal(manifest.host_permissions.includes('<all_urls>'), false);
  assert.deepEqual(manifest.optional_host_permissions, ['http://*/*', 'https://*/*']);
  assert.equal(manifest.web_accessible_resources[0].resources.includes('src/blocked/custom.html'), true);
});

test('schedule engine: default, overnight, custom pause durations, and backwards compatibility', () => {
  const atStart = localTime(2026, 11, 30, 7, 0, 0);
  const atEnd = localTime(2026, 11, 30, 20, 0, 0);
  const active = evaluateFocusState(DEFAULT_SETTINGS, localTime(2026, 11, 30, 13, 30, 0));
  assert.equal(active.mode, MODES.ACTIVE);
  assert.equal(Math.round(active.progress * 100), 50);
  assert.equal(active.sessionStartMs, atStart);
  assert.equal(active.sessionEndMs, atEnd);

  // Backwards compatibility with older saved settings
  const migrated = normaliseSettings({
    masterEnabled: true,
    startTime: '08:00',
    endTime: '19:00',
    activeDays: [1, 2, 3, 4, 5],
    theme: 'dark',
  });
  assert.equal(migrated.userName, 'Abod');
  assert.deepEqual(migrated.priorities, ['VLM', 'GRE', 'Road to Stanford']);
  assert.equal(migrated.pauseDurationMinutes, 10);
  assert.equal(migrated.sceneMode, 'auto');
  assert.deepEqual(migrated.customSites, []);

  // Configurable pause duration progress calculation (20 min pause halfway through = 50%)
  const now = localTime(2026, 11, 30, 10, 0, 0);
  const paused20 = evaluateFocusState(
    { ...DEFAULT_SETTINGS, pauseDurationMinutes: 20, pauseUntil: now + 10 * 60 * 1000 },
    now
  );
  assert.equal(paused20.mode, MODES.PAUSED);
  assert.equal(Math.round(paused20.progress * 100), 50);

  // Pause capping near session end
  const nearEnd = localTime(2026, 11, 30, 19, 55, 0);
  const capped = evaluateFocusState(
    { ...DEFAULT_SETTINGS, pauseUntil: nearEnd + PAUSE_DURATION_MS },
    nearEnd
  );
  assert.equal(capped.nextTransitionMs, atEnd);
  assert.equal(parseTimeString('24:00'), null);
  assert.equal(validateSchedule({ startTime: '09:00', endTime: '09:00', activeDays: [1] }).valid, false);
  assert.equal(formatCountdown(9 * 60 * 1000 + 5000, { compactUnderHour: true }), '09:05');
});

test('custom domain parser normalises URLs and rejects invalid or built-in domains', () => {
  assert.deepEqual(parseCustomDomain('https://www.Reddit.com/r/MachineLearning'), {
    valid: true,
    domain: 'reddit.com',
  });
  assert.deepEqual(parseCustomDomain('x.com'), { valid: true, domain: 'x.com' });
  assert.equal(parseCustomDomain('youtube.com').valid, false);
  assert.equal(parseCustomDomain('not a domain').valid, false);
  assert.equal(parseCustomDomain('').valid, false);
});

test('companion engine: short readable reminders, 3-tier escalation, and anti-repetition', () => {
  assert.equal(resolveEscalationTier(1, 'adaptive'), 1);
  assert.equal(resolveEscalationTier(2, 'adaptive'), 2);
  assert.equal(resolveEscalationTier(4, 'adaptive'), 3);
  assert.equal(resolveEscalationTier(10, 'minimal'), 1);

  let recentIds = [];
  const pickedIds = [];
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const r = selectCompanionReminder({
      settings: DEFAULT_SETTINGS,
      siteId: 'youtube',
      siteName: 'YouTube',
      attemptCount: attempt,
      remainingMs: 3 * 3600 * 1000,
      endClock: '20:00',
      recentIds,
      randomFn: () => 0.1,
    });
    assert.ok(r.lead.length <= 70, `Reminder lead should stay concise: "${r.lead}"`);
    pickedIds.push(r.id);
    recentIds = r.recentIds;
  }
  assert.equal(new Set(pickedIds).size, pickedIds.length, 'Consecutive reminders must not repeat');
});

test('progress engine: idempotent session crediting, pause deduction, streaks, and daily rollover', () => {
  const day1Mid = localTime(2026, 11, 28, 12, 0, 0);
  const afterEnd = localTime(2026, 11, 28, 20, 1, 0);

  let prog = createDefaultProgress(day1Mid);
  ({ progress: prog } = reconcileSessionProgress(
    prog,
    DEFAULT_SETTINGS,
    evaluateFocusState(DEFAULT_SETTINGS, day1Mid),
    day1Mid
  ));
  prog.activeSession.pausedMs = PAUSE_DURATION_MS;
  ({ progress: prog } = reconcileSessionProgress(
    prog,
    DEFAULT_SETTINGS,
    evaluateFocusState(DEFAULT_SETTINGS, afterEnd),
    afterEnd
  ));
  assert.equal(prog.completedSessions, 1);
  assert.equal(prog.protectedMinutes, 770);

  // Idempotent on re-run
  ({ progress: prog } = reconcileSessionProgress(
    prog,
    DEFAULT_SETTINGS,
    evaluateFocusState(DEFAULT_SETTINGS, afterEnd + 240000),
    afterEnd + 240000
  ));
  assert.equal(prog.completedSessions, 1);

  prog.completedDates = ['2026-11-26', '2026-11-27', '2026-11-28'];
  assert.equal(computeCurrentStreak(prog.completedDates, afterEnd), 3);
  const summary = summariseProgress(prog, afterEnd);
  assert.equal(summary.milestones.find((m) => m.id === 'three-day-rhythm').unlocked, true);

  prog = recordBlockedAttempt(prog, 'youtube', day1Mid);
  assert.equal(prog.dailyAttempts.total, 1);
  assert.equal(summariseProgress(prog, localTime(2026, 11, 29, 9, 0, 0)).dailyAttempts.total, 0);
});
