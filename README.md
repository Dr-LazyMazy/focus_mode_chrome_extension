# Focus Mode — Lightweight Chrome Manifest V3 Blocker

A calm, privacy-first **Google Chrome Manifest V3** extension built in pure vanilla JavaScript, HTML5, and CSS3 — with **zero frameworks, zero tracking, and zero external requests**.

Focus Mode blocks distracting websites during your daily focus hours and replaces them with a clean, high-contrast countdown screen that reminds you what matters (**VLM · GRE · Road to Stanford** — fully customisable).

---

## Visual Preview

| Stanford-Inspired Blocked Page | Harvard-Inspired Blocked Page |
| :---: | :---: |
| ![Stanford-inspired Focus Mode blocked page](docs/screenshots/blocked-stanford.webp) | ![Harvard-inspired Focus Mode blocked page](docs/screenshots/blocked-harvard.webp) |

<p align="center">
  <img src="docs/screenshots/popup.webp" alt="Focus Mode minimalist toolbar popup" width="340" />
</p>

---

## How Focus Mode Works (At a Glance)

Focus Mode uses Chrome's built-in **`declarativeNetRequest`** *(Chrome's native network-blocking engine)* instead of slow background scripts. Your browser blocks restricted tabs before they load, and the **service worker** *(the lightweight background script)* goes completely asleep after ~30 seconds.

```text
  You type youtube.com (or any custom site you added)
          │
          ▼
  ┌──────────────────────────────────────────────────────────┐
  │  Chrome Native DNR Ruleset (runs inside Chrome itself)   │
  │  • Zero content scripts injected into websites           │
  │  • Unrelated websites stay 100% untouched                │
  └──────────────────────────┬───────────────────────────────┘
                             │ Redirects top-level tab
                             ▼
  ┌──────────────────────────────────────────────────────────┐
  │  Local Blocked Page (100% offline, zero external calls)  │
  │  • Personal reminder addressing you by name              │
  │  • Large, high-contrast centred countdown timer          │
  │  • Your priorities + custom background & emblem          │
  └──────────────────────────────────────────────────────────┘
```

### Event-Driven Architecture

```mermaid
flowchart LR
    A["Schedule Boundary<br/>(One-Shot chrome.alarms)"] --> SW["Stateless Service Worker<br/>(Sleeps after ~30s idle)"]
    B["Toolbar Popup<br/>(Settings & Pause)"] --> SW
    SW <--> ST["chrome.storage.local<br/>(100% local settings)"]
    SW -->|Enable / Disable| DNR["Static + Dynamic<br/>DNR Redirect Rules"]
    SW -->|One-Shot Sweep| TABS["Already-Open Restricted Tabs<br/>(No broad 'tabs' permission)"]
    DNR --> BP["Minimal Full-Screen<br/>Blocked Page"]
```

---

## Customise Everything (Directly in the Popup)

Every user can adapt Focus Mode to their own goals, websites, and aesthetics — no code edits required.

| What You Can Change | Where to Find It | Options Available |
|---|---|---|
| **Blocked Websites** | **Restricted Websites** card | Comes with **YouTube** (`youtube.com`, `youtu.be`, `youtube-nocookie.com`), **LinkedIn** (`linkedin.com`, `lnkd.in`), and **Amazon Türkiye** (`amazon.com.tr`). Add up to **15 custom websites** (e.g. `reddit.com`, `instagram.com`, `x.com`) with on-demand per-site permission prompts. |
| **Focus Schedule** | **Focus Schedule** drawer | Set any start time, end time (including **overnight schedules** like `22:00–06:00`), and active days (`Mon–Sun`). |
| **Temporary Pause Length** | **Focus Schedule** drawer | Choose **5, 10, 15, 20, or 30 minutes**. Pausing lives strictly inside the toolbar popup to prevent impulse clicks on the blocked page. |
| **Background & Emblem** | **Personalise** drawer | Choose **Harvard & Stanford (Auto)**, **Stanford Only**, **Harvard Only**, or **Custom** — upload any local background photo, logo/emblem, and **Institution / Company Name**. |
| **Name & Commitments** | **Personalise** drawer | Set your preferred name and up to **3 focus priorities** (default: `VLM · GRE · Road to Stanford`). |
| **Reminder Tone & Style** | **Personalise** drawer | Pick **Balanced**, **Warm**, or **Direct** tone, plus **Adaptive**, **Calm**, or **Minimal** escalation style. |
| **Theme & Progress** | Popup footer & **Personalise** | Native **System / Light / Dark** appearance, plus an optional local **Protected Focus Progress** counter (completed sessions, streaks, and protected hours). |

---

## Quick Install (3 Steps — Chrome Load Unpacked)

1. **Download the code:**
   ```bash
   git clone https://github.com/Dr-LazyMazy/focus_mode_chrome_extension.git
   ```
2. **Open Chrome Extensions:** Go to `chrome://extensions` and turn on **Developer mode** (top right).
3. **Load the folder:** Click **Load unpacked**, select the `focus_mode_chrome_extension` folder, and pin **Focus Mode** in your toolbar.

<details>
<summary><strong>Optional: Enable Focus Mode in Incognito Windows</strong></summary>

1. On `chrome://extensions`, click **Details** on the **Focus Mode** card.
2. Toggle **Allow in Incognito** ON.

</details>

---

## Project Workflow & Folder Tree

```text
focus_mode_chrome_extension/
├── manifest.json                      # Manifest V3 config & least-privilege permissions
├── AGENTS.md                          # Structured architecture & test guide for AI coding agents
├── llms.txt                           # Concise plain-text project index for LLM search/crawlers
├── LICENSE                            # MIT License
├── rules/
│   └── block_rules.json               # Static DNR ruleset (YouTube, LinkedIn, Amazon Türkiye)
├── src/
│   ├── shared/                        # Pure, zero-dependency logic & design tokens
│   │   ├── constants.js               # Defaults, site registry, storage & alarm keys
│   │   ├── schedule.js                # Schedule math, overnight windows & domain validation
│   │   ├── companion.js               # Contextual reminder engine & 3-tier escalation
│   │   ├── progress.js                # Local protected-focus sessions, streaks & milestones
│   │   ├── tokens.css                 # Shared warm light/dark CSS variables (light-dark())
│   │   └── theme-init.js              # Early CSP-safe theme loader (zero flash)
│   ├── background/
│   │   └── service-worker.js          # Stateless MV3 worker: DNR, dynamic rules, alarms, sweep
│   ├── popup/                         # Compact sans-serif toolbar UI
│   │   ├── popup.html
│   │   ├── popup.css
│   │   └── popup.js
│   └── blocked/                       # Minimal full-screen blocked pages
│       ├── youtube.html               # Thin entry point for YouTube
│       ├── linkedin.html              # Thin entry point for LinkedIn
│       ├── amazon.html                # Thin entry point for Amazon Türkiye
│       ├── custom.html                # Shared entry point for user-added custom websites
│       ├── blocked.css
│       └── blocked.js
├── assets/
│   ├── icons/                         # 16×16, 48×48, 128×128 extension icons
│   ├── emblem/                        # Original geometric Horizon Arch SVG
│   └── backgrounds/                   # Locally bundled campus-inspired WebP scenes
├── tests/
│   └── extension.test.mjs             # Fast zero-dependency Node.js unit tests (`node --test`)
└── docs/
    └── screenshots/                   # README preview screenshots
```

---

## Privacy & Minimal Permissions

Focus Mode never injects scripts into external websites, never reads your browsing history, and emits **zero external network requests**.

| Permission | Scope | Why It Exists |
|---|---|---|
| `declarativeNetRequestWithHostAccess` | Bound strictly to declared hosts | Redirects restricted sites without triggering broad *"Block content on any page"* warnings. |
| `storage` | Local device only (`chrome.storage.local`) | Saves your schedule, priorities, pause timestamp, and optional custom images offline. |
| `alarms` | One-shot boundary alarms | Wakes the service worker only when a focus window starts, ends, or a pause finishes. |
| `host_permissions` | 6 default domains only | Covers YouTube, LinkedIn, and Amazon Türkiye — plus one-shot tab sweeps without needing `"tabs"`. |
| `optional_host_permissions` | Requested **only** when you add a custom site | Never granted at install; asks per domain when you add a custom site, and revokes on removal. |
| **Explicitly omitted** | No `"tabs"`, no `"<all_urls>"`, no `content_scripts` | Unrelated tabs remain unreadable and completely unaffected. |

---

## Verified Performance (Chrome 158, macOS Apple Silicon)

Tested in an isolated Chrome profile with 6 open tabs settled at steady state:

| Metric | Measured Result |
|---|---|
| **Service worker dormancy** | Terminates cleanly at **~30 s** idle (zero polling or keep-alive) |
| **Idle CPU (6 open tabs)** | **0.00%** baseline vs **0.00%** enabled (SW dormant) |
| **Browser process count (6 tabs)** | **13** baseline vs **13 (+0)** enabled (SW dormant) |
| **Steady-state memory delta** | **+13.4 MB** (+0.8% total browser RSS across 13 processes) |
| **Blocked page JS heap** | **~1.2 MB** (loads only 1 local WebP; pauses ticks when tab is hidden) |
| **External network requests** | **0** |

Run the included unit test suite locally anytime (Node.js 20+, zero `npm install` needed):

```bash
node --test
```

---

## Known Limitations & Personal Inspiration Note

- **Embedded videos (`main_frame`-only):** Blocking applies to top-level page visits so educational YouTube videos embedded in docs or lectures still work.
- **Protected time ≠ verified study time:** Protected hours count maintained blocking windows, not monitored study output.
- **Inspiration & non-affiliation:** Preview screenshots show personal-inspiration setups with university crests; official university logo files are excluded from this repository (built-in scenes display clean typography by default). Users can upload any institution, university, or company logo, name, and background image locally via **Personalise → Blocked Page Background & Emblem**. This project is not affiliated with or endorsed by Harvard University or Stanford University.

---

## Licence

Released under the [MIT License](LICENSE).
