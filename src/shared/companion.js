/**
 * Focus Mode — Personal Accountability Companion Engine.
 *
 * Produces short, clear, easily readable reminders tailored to:
 *  - Preferred name (default: Abod)
 *  - Attempted site (YouTube, LinkedIn, Amazon Türkiye)
 *  - Current priorities (default: VLM, GRE, Road to Stanford)
 *  - Remaining focus time
 *  - Daily attempt count (gentle 3-tier escalation without guilt or clutter)
 *  - Anti-repetition history (avoids repeating recent messages)
 */

const RECENT_HISTORY_LIMIT = 8;

export function resolveEscalationTier(attemptCount, frequency = 'adaptive') {
  const count = Math.max(1, Number(attemptCount) || 1);
  if (frequency === 'minimal') return 1;
  if (frequency === 'calm') {
    if (count >= 6) return 3;
    if (count >= 3) return 2;
    return 1;
  }
  if (count >= 4) return 3;
  if (count >= 2) return 2;
  return 1;
}

function formatHoursLeft(remainingMs) {
  const mins = Math.max(1, Math.round(remainingMs / 60000));
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem >= 15 ? `${hrs}h ${rem}m` : `${hrs} hour${hrs === 1 ? '' : 's'}`;
}

/**
 * Short, scannable, single-breath reminders designed for effortless readability.
 * Every entry provides a crisp `lead` sentence and optional short `emphasis` subtitle.
 */
function buildCatalogue({ name, p1, p2, p3, siteName, endClock, remainingLabel }) {
  return [
    /* ===================== TIER 1 — FRIENDLY REMINDER ===================== */
    {
      id: 't1-yt-1',
      tier: 1,
      sites: ['youtube'],
      tones: ['balanced', 'warm'],
      lead: `${name}, your ${p1} project is waiting.`,
      emphasis: `YouTube can wait until ${endClock}.`,
    },
    {
      id: 't1-yt-2',
      tier: 1,
      sites: ['youtube'],
      tones: ['balanced', 'direct'],
      lead: `${name}, another video will not move ${p2} forward.`,
      emphasis: 'Your future is being built today.',
    },
    {
      id: 't1-yt-3',
      tier: 1,
      sites: ['youtube'],
      tones: ['warm', 'balanced'],
      lead: `${name}, remember why you started.`,
      emphasis: 'Let us make this hour count.',
    },
    {
      id: 't1-li-1',
      tier: 1,
      sites: ['linkedin'],
      tones: ['balanced', 'warm'],
      lead: `${name}, the feed can wait until ${endClock}.`,
      emphasis: `Your ${p1} work matters more right now.`,
    },
    {
      id: 't1-li-2',
      tier: 1,
      sites: ['linkedin'],
      tones: ['balanced', 'direct'],
      lead: 'Build the work worth sharing later.',
      emphasis: `${p1} and ${p2} come first today.`,
    },
    {
      id: 't1-amz-1',
      tier: 1,
      sites: ['amazon'],
      tones: ['balanced', 'warm'],
      lead: `${name}, shopping can wait until ${endClock}.`,
      emphasis: 'Stay with your focus block.',
    },
    {
      id: 't1-amz-2',
      tier: 1,
      sites: ['amazon'],
      tones: ['balanced', 'direct'],
      lead: 'Nothing in that basket is urgent.',
      emphasis: `Back to ${p1} and ${p2}.`,
    },
    {
      id: 't1-gen-1',
      tier: 1,
      sites: ['any'],
      tones: ['balanced', 'warm'],
      lead: `${name}, remember what you are working towards.`,
      emphasis: 'Your future is being built today.',
    },
    {
      id: 't1-gen-2',
      tier: 1,
      sites: ['any'],
      tones: ['direct', 'balanced'],
      lead: `${siteName} is paused until ${endClock}.`,
      emphasis: `Stay focused on ${p1}.`,
    },
    {
      id: 't1-final-stretch',
      tier: 1,
      sites: ['any'],
      tones: ['balanced', 'warm', 'direct'],
      lateOnly: true,
      lead: `Final stretch, ${name} — ${remainingLabel} left.`,
      emphasis: 'Finish today’s focus block strong.',
    },

    /* ===================== TIER 2 — WITTY / FIRMER ===================== */
    {
      id: 't2-yt-1',
      tier: 2,
      sites: ['youtube'],
      tones: ['balanced'],
      lead: `Back at YouTube already, ${name}?`,
      emphasis: `Your ${p1} work is a better use of this hour.`,
    },
    {
      id: 't2-yt-2',
      tier: 2,
      sites: ['youtube'],
      tones: ['balanced', 'direct'],
      lead: 'Another recommended video will not raise your GRE score.',
      emphasis: `Stay on track until ${endClock}.`,
    },
    {
      id: 't2-li-1',
      tier: 2,
      sites: ['linkedin'],
      tones: ['balanced'],
      lead: `Still checking LinkedIn, ${name}?`,
      emphasis: 'Real progress happens away from the feed.',
    },
    {
      id: 't2-li-2',
      tier: 2,
      sites: ['linkedin'],
      tones: ['balanced', 'direct'],
      lead: 'Same feed, same distractions.',
      emphasis: `Put this hour into ${p1}.`,
    },
    {
      id: 't2-amz-1',
      tier: 2,
      sites: ['amazon'],
      tones: ['balanced', 'direct'],
      lead: `Window shopping again, ${name}?`,
      emphasis: `Finish this block first — ${siteName} opens at ${endClock}.`,
    },
    {
      id: 't2-gen-1',
      tier: 2,
      sites: ['any'],
      tones: ['balanced', 'warm'],
      lead: `${name}, close this tab and take one step forward.`,
      emphasis: `${p3} is built one focused hour at a time.`,
    },
    {
      id: 't2-gen-2',
      tier: 2,
      sites: ['any'],
      tones: ['warm'],
      lead: `Feeling restless, ${name}?`,
      emphasis: 'Take a two-minute stretch instead of scrolling.',
    },
    {
      id: 't2-gen-3',
      tier: 2,
      sites: ['any'],
      tones: ['direct', 'balanced'],
      lead: `${name}, do not trade a strong afternoon for a quick scroll.`,
      emphasis: `${remainingLabel} left in today’s session.`,
    },

    /* ===================== TIER 3 — DIRECT ACCOUNTABILITY ===================== */
    {
      id: 't3-gen-1',
      tier: 3,
      sites: ['any'],
      tones: ['balanced', 'direct'],
      lead: `${name}, you set this boundary for a reason.`,
      emphasis: 'Close the tab and protect the next hour.',
    },
    {
      id: 't3-gen-2',
      tier: 3,
      sites: ['any'],
      tones: ['balanced', 'warm'],
      lead: `Hold the line, ${name}.`,
      emphasis: `Give ${p1} twenty uninterrupted minutes right now.`,
    },
    {
      id: 't3-yt-1',
      tier: 3,
      sites: ['youtube'],
      tones: ['balanced', 'direct'],
      lead: `${name}, YouTube stays closed until ${endClock}.`,
      emphasis: `Return to ${p1} or ${p2}.`,
    },
    {
      id: 't3-li-1',
      tier: 3,
      sites: ['linkedin'],
      tones: ['balanced', 'direct'],
      lead: `${name}, step out of the feed loop.`,
      emphasis: `Check messages after ${endClock}.`,
    },
    {
      id: 't3-amz-1',
      tier: 3,
      sites: ['amazon'],
      tones: ['balanced', 'direct'],
      lead: `Leave the store for after ${endClock}, ${name}.`,
      emphasis: 'Your attention is worth more than this tab.',
    },
    {
      id: 't3-warm-1',
      tier: 3,
      sites: ['any'],
      tones: ['warm'],
      lead: `${name}, start with one small task right now.`,
      emphasis: 'Momentum returns the moment you begin.',
    },
  ];
}

/**
 * Select a fresh, short contextual reminder while avoiding recent repetition.
 */
export function selectCompanionReminder({
  settings,
  siteId,
  siteName,
  attemptCount = 1,
  remainingMs = 0,
  endClock = '20:00',
  recentIds = [],
  randomFn = Math.random,
}) {
  const name = settings.userName || 'Abod';
  const priorities = settings.priorities || ['VLM', 'GRE', 'Road to Stanford'];
  const p1 = priorities[0] || 'VLM';
  const p2 = priorities[1] || p1;
  const p3 = priorities[2] || p1;
  const tone = settings.companionTone || 'balanced';
  const frequency = settings.reminderFrequency || 'adaptive';

  if (frequency === 'minimal') {
    return {
      id: 'minimal-quiet',
      tier: 1,
      lead: `${name}, remember why you started.`,
      emphasis: '',
      note: '',
      recentIds: Array.isArray(recentIds) ? recentIds.slice(-RECENT_HISTORY_LIMIT) : [],
    };
  }

  const tier = resolveEscalationTier(attemptCount, frequency);
  const isLateStretch = remainingMs > 0 && remainingMs <= 90 * 60 * 1000;
  const remainingLabel = formatHoursLeft(remainingMs);

  const catalogue = buildCatalogue({
    name,
    p1,
    p2,
    p3,
    siteName,
    endClock,
    remainingLabel,
  });

  const filterPool = (strictSite, strictTone, excludeRecent) => {
    const recentSet = new Set(excludeRecent ? recentIds : []);
    return catalogue.filter((item) => {
      if (item.tier !== tier) return false;
      if (item.lateOnly && !isLateStretch) return false;
      if (recentSet.has(item.id)) return false;

      const siteMatch = strictSite
        ? item.sites.includes(siteId)
        : item.sites.includes(siteId) || item.sites.includes('any');
      if (!siteMatch) return false;

      if (strictTone && !item.tones.includes(tone)) return false;
      return true;
    });
  };

  let candidates = [];
  if (isLateStretch && tier === 1 && !recentIds.includes('t1-final-stretch') && randomFn() < 0.35) {
    candidates = catalogue.filter((c) => c.id === 't1-final-stretch');
  }

  if (candidates.length === 0) candidates = filterPool(true, true, true);
  if (candidates.length === 0) candidates = filterPool(false, true, true);
  if (candidates.length === 0) candidates = filterPool(false, false, true);
  if (candidates.length === 0) candidates = filterPool(false, false, false);

  const picked = candidates[Math.floor(randomFn() * candidates.length)] || catalogue[0];

  const nextRecent = [...recentIds.filter((id) => id !== picked.id), picked.id].slice(
    -RECENT_HISTORY_LIMIT
  );

  return {
    id: picked.id,
    tier,
    lead: picked.lead,
    emphasis: frequency === 'calm' ? '' : picked.emphasis,
    note: '',
    recentIds: nextRecent,
  };
}
