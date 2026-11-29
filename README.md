# Focus Mode

A lightweight, privacy-first **Google Chrome Manifest V3** extension built with vanilla JavaScript, HTML5, and CSS3 to protect daily focus hours (**VLM · GRE · Road to Stanford**).

Focus Mode blocks direct navigation to **YouTube**, **LinkedIn**, and **Amazon Türkiye** during configurable daily focus hours (`07:00–20:00`, Monday–Sunday by default) and redirects visits to a calm, high-contrast full-screen screen with a large centred countdown, short personal reminders, and customisable backgrounds and emblems.

---

## Preview

| Stanford-Inspired Blocked Page | Harvard-Inspired Blocked Page |
| :---: | :---: |
| ![Stanford-inspired Focus Mode blocked page](docs/screenshots/blocked-stanford.webp) | ![Harvard-inspired Focus Mode blocked page](docs/screenshots/blocked-harvard.webp) |

<p align="center">
  <img src="docs/screenshots/popup.webp" alt="Focus Mode minimalist toolbar popup" width="340" />
</p>

---

## Features

- **Native Website Blocking (`declarativeNetRequest`)**: Restricts direct top-level (`main_frame`) HTTP and HTTPS navigation — including cross-origin link clicks — for:
  - **YouTube:** `youtube.com` (all subdomains), `youtu.be`, `youtube-nocookie.com`
  - **LinkedIn:** `linkedin.com` (all subdomains), `lnkd.in`
  - **Amazon Türkiye:** `amazon.com.tr` (all subdomains — other Amazon domains such as `amazon.com` and `amazon.co.uk` remain unaffected)
- **Minimal, Accessible Blocked Page:** Large, clean sans-serif typography, dominant centred countdown timer, smooth high-contrast scrim, and zero on-page pause buttons so impulse visits stay blocked cleanly.
- **Personal Accountability Companion:** Short, varied local reminders addressing you by name with gentle 3-tier progression on repeated attempts and an 8-item anti-repetition buffer — zero continuous browsing monitoring.
- **Full Visual & Personal Customisation (100% Local):**
  - Edit your preferred name, up to 3 commitment labels (default: `VLM · GRE · Road to Stanford`), companion tone (`Balanced`, `Warm`, `Direct`), and reminder style (`Adaptive`, `Calm`, `Minimal`).
  - Choose between **Harvard & Stanford (Auto)**, **Stanford Only**, **Harvard Only**, or **Custom Background & Emblem** — upload your own local background image, institution/company logo, and custom name directly from the popup (compressed and stored strictly locally in `chrome.storage.local`).
- **Event-Driven Reliability & Compact Toolbar Popup:**
  - Configurable daily or overnight schedules using single one-shot `chrome.alarms` transitions (zero polling or keep-alive hacks).
  - One-shot sweep of already-open restricted tabs when focus activates (without requesting the broad `"tabs"` permission).
  - Temporary **10-minute pause** inside the toolbar popup with persistent recovery across browser restarts and sleep/wake, plus a native `<dialog>` confirmation before disabling active protection.
  - Optional local **Protected Focus Progress** tracking completed sessions, streaks, and net protected time (explicitly distinguished from verified study time).
  - Native **System / Light / Dark** appearance (`color-scheme` + `light-dark()`).

---

## Installation (Chrome Load Unpacked)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/Dr-LazyMazy/focus_mode_chrome_extension.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right corner), click **Load unpacked**, and select the cloned repository folder.
4. Pin **Focus Mode** to your Chrome toolbar. *(Optional: click **Details → Allow in Incognito** to enable protection in Incognito windows.)*

---

## Architecture & Project Layout

```text
├── manifest.json                      # Manifest V3 manifest (least-privilege permissions)
├── rules/
│   └── block_rules.json               # Static DNR ruleset (3 main_frame redirect rules)
├── src/
│   ├── shared/
│   │   ├── constants.js               # Defaults, site registry, storage & alarm keys
│   │   ├── schedule.js                # Pure schedule evaluation, overnight windows, formatting
│   │   ├── companion.js               # Contextual reminder selector & gentle 3-tier escalation
│   │   ├── progress.js                # Local protected-focus sessions, streaks & milestones
│   │   ├── tokens.css                 # Warm light/dark design tokens (clean sans-serif)
│   │   └── theme-init.js              # Synchronous MV3 CSP-safe early theme initialiser
│   ├── background/
│   │   └── service-worker.js          # Stateless, event-driven MV3 background service worker
│   ├── popup/
│   │   ├── popup.html                 # Compact toolbar popup + native <dialog> confirmation
│   │   ├── popup.css                  # Accessible sans-serif warm light/dark styling
│   │   └── popup.js                   # Controls, schedule, personalisation & custom image picker
│   └── blocked/
│       ├── youtube.html               # Thin entry point (data-site="youtube")
│       ├── linkedin.html              # Thin entry point (data-site="linkedin")
│       ├── amazon.html                # Thin entry point (data-site="amazon")
│       ├── blocked.css                # Full-screen high-contrast blocked page styling
│       └── blocked.js                 # Shared scene loader, companion copy & live countdown
├── assets/
│   ├── icons/                         # 16×16, 48×48, 128×128 PNG extension icons
│   ├── emblem/                        # Original geometric Horizon Arch SVG mark
│   └── backgrounds/                   # Locally bundled WebP campus-inspired scenes
└── docs/
    └── screenshots/                   # README preview screenshots
```

---

## Privacy & Permissions

Focus Mode is designed with **least-privilege permissions** and makes **zero external network requests** (no analytics, no telemetry, no remote fonts, no content scripts).

| Manifest Key | Value | Purpose |
|---|---|---|
| `permissions` | `declarativeNetRequestWithHostAccess`, `storage`, `alarms` | Scoped DNR redirect rules (avoids broad "Block content on any page" warnings), local preference persistence, single one-shot transition alarms. |
| `host_permissions` | `*://*.youtube.com/*`, `*://*.youtu.be/*`, `*://*.youtube-nocookie.com/*`, `*://*.linkedin.com/*`, `*://*.lnkd.in/*`, `*://*.amazon.com.tr/*` | Required for `declarativeNetRequest` redirects and one-shot open-tab sweeps without requesting the global `"tabs"` permission. |
| `web_accessible_resources` | `src/blocked/{youtube,linkedin,amazon}.html` (`http://*/*`, `https://*/*`) | Allows Chrome to complete DNR redirects to the 3 static blocked HTML pages on cross-origin link clicks (grants zero read/write access to websites). |
| **Explicitly omitted** | No `"tabs"`, no `"<all_urls>"`, no `"scripting"`, no `content_scripts` | Unrelated tabs remain unreadable; zero DOM injection on external websites. |

---

## Verified Performance (Chrome 158, macOS Apple Silicon)

Measured in an isolated Chrome profile across a settled 6-tab multi-site workload:

| Metric | Measured Result |
|---|---|
| **Service worker dormancy** | Terminates cleanly at **~30 s** idle (zero polling or keep-alive) |
| **Steady-state idle CPU (6 tabs)** | **0.00%** (baseline) vs **0.00%** (enabled, SW dormant) |
| **Steady-state process count (6 tabs)** | **13** (baseline) vs **13 (+0)** (enabled, SW dormant) |
| **Steady-state memory delta (6 tabs)** | **+13.4 MB** (+0.8% total browser RSS across 13 processes) |
| **Blocked page JS heap** | **~1.2 MB** (single local WebP loaded; ticks pause when tab is hidden) |
| **External network requests** | **0** |

---

## Known Limitations & Attribution Note

- **Embedded YouTube videos (`main_frame`-only):** By design, rules target `main_frame` navigation only so YouTube videos embedded inside lectures or documentation on unrelated sites remain playable.
- **Protected time vs. study time:** Completed sessions count scheduled blocking boundaries, not verified study activity.
- **Personal inspiration & custom logo note:** The screenshots above show personal-inspiration setups with university crests; official university logo files are intentionally excluded from this repository (the built-in scenes gracefully display clean typography by default). You can upload any institution, university, or company logo, name, and background image locally via **Personalise → Blocked Page Background & Emblem**. This project is not affiliated with, sponsored by, or endorsed by Harvard University or Stanford University.

---

## Licence

Released under the [MIT License](LICENSE).
