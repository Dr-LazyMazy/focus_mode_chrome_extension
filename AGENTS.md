# AGENTS.md — Guide for AI Coding Agents & Automated Tools

This file helps AI coding agents understand, navigate, test, and safely modify **Focus Mode**, a lightweight Google Chrome **Manifest V3** extension built in vanilla JavaScript, HTML5, and CSS3.

## Project Summary

- **Purpose:** Privacy-first Chrome Manifest V3 website blocker and personal accountability companion with configurable schedules, temporary pauses, custom blocked domains, and customisable full-screen blocked pages.
- **Stack:** Vanilla ES modules (`.js`), HTML5, CSS3 (`color-scheme`, `light-dark()`, `:has()`, native `<dialog>`). Zero frameworks, zero bundlers, zero npm runtime dependencies.
- **Target runtime:** Modern Chromium / Google Chrome Manifest V3.

## Non-Negotiable Architecture Invariants

1. **Stateless service worker (`src/background/service-worker.js`):** Register all Chrome event listeners synchronously at top level. Never persist state in module globals; always read from `chrome.storage.local` and use one-shot `chrome.alarms` (never `setInterval` or keep-alive ports).
2. **Least-privilege permissions (`manifest.json`):**
   - Keep `permissions` strictly to `["declarativeNetRequestWithHostAccess", "storage", "alarms"]`.
   - Never add `"tabs"`, `"<all_urls>"`, `"scripting"`, or `content_scripts`.
   - Custom user-added domains MUST use `optional_host_permissions` requested inside a user gesture via `chrome.permissions.request()` and enforced via `chrome.declarativeNetRequest.updateDynamicRules()` (`id >= 1000`).
3. **100% local & privacy-first:** No external network calls, remote fonts, remote images, analytics, or browsing history collection.
4. **Accessible, minimal blocked page (`src/blocked/`):** Clean sans-serif typography, large readable countdown, high contrast scrim, and no on-page pause bypass button (temporary pause belongs strictly in `src/popup/`).
5. **Async style:** Use `async`/`await` consistently; return `true` synchronously from `chrome.runtime.onMessage` listeners handling async work.

## Key Files & Responsibilities

| Path | Role |
|---|---|
| `manifest.json` | MV3 manifest, static DNR ruleset declaration, scoped `host_permissions`, `optional_host_permissions`, `web_accessible_resources`. |
| `rules/block_rules.json` | Static `main_frame` DNR redirect rules (`id: 1..3`) for YouTube, LinkedIn, and Amazon Türkiye. |
| `src/shared/constants.js` | Immutable defaults, storage keys, alarm names, message types, valid options. |
| `src/shared/schedule.js` | Pure schedule window math (daytime + overnight), domain normalisation (`parseCustomDomain`), and settings sanitisation. |
| `src/shared/companion.js` | Contextual reminder library, 3-tier gentle escalation, and anti-repetition ring buffer. |
| `src/shared/progress.js` | Local protected-focus session crediting (idempotent), streaks, daily attempts, and milestones. |
| `src/background/service-worker.js` | Idempotent `reconcileState()` orchestrating static + dynamic DNR rules, one-shot alarms, badge updates, and one-shot existing-tab sweeps. |
| `src/popup/popup.{html,css,js}` | Toolbar UI: master toggle + `<dialog>` confirmation, live countdown, configurable pause, custom site manager, schedule editor, personalisation & local canvas-compressed custom background/emblem uploads. |
| `src/blocked/{youtube,linkedin,amazon,custom}.html` + `blocked.{css,js}` | Minimal full-screen blocked pages with graceful logo fallback and visibility-aware wall-clock countdown. |
| `tests/extension.test.mjs` | Zero-dependency Node.js unit tests for manifest invariants, schedule math, custom domain parsing, companion logic, and progress accounting. |

## Verification Commands

Run unit tests (requires Node.js 20+, zero dependencies):

```bash
node --test
```

Syntax-check all ES modules:

```bash
node --check src/background/service-worker.js src/popup/popup.js src/blocked/blocked.js src/shared/constants.js src/shared/schedule.js src/shared/companion.js src/shared/progress.js
```
