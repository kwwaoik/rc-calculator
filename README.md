# HK Reserve Capacity Calculator (TPDM Vol. 4)

A browser-based Traffic Signal Reserve Capacity (`R.C.(C)` / `R.C.ult`), Saturation Flow, Delay, Queue Length, and Cycle Time Diagram calculator aligned with **TPDM Volume 4 (Road Traffic Signals)**. All calculations, diagram exports, and project storage run 100% locally in your browser with zero backend dependencies.

- **Live Web App:** https://kwwaoik.github.io/rc-calculator/
- **Version:** `v0.3.1` (`2026-12-18`) · Created by Gemini

## Key Features

- **TPDM Vol. 4 Capacity & Timing Engine**:
  - Saturation flow calculations (`w`, turning radius `r`, nearside deduction, uphill gradient, flared lane capacity, opposed right-turn deduction, and manual share-effect adjustments with engineering notes).
  - Multi-stage & cyclic wrap-around **Critical Path Method (CPM)** stage timing solver, supporting Simple and Detailed Pedestrian Signal Groups (2B-3), `G_min` / parallel-ped floor locks, and Reserve Capacity (`R.C.(C)` and `R.C.ult`).
  - Automatic shared-lane `y`-value balancing with support for **locked double-white-line dedicated lanes**, **disabled turning radius on straight-only lanes**, and **one-click total arm width split**.
  - **Webster** & **TPDM-modified Akçelik** delay and queue length checks (`X < 0.90` / `X ≥ 0.90`).
- **Engineering Diagrams & Interactive Workflows**:
  - Proportional-seconds **TPDM DS-2 Cycle Time Diagram** with toggleable **Critical Path** highlight (`關鍵路徑`), Filter/Indicative turn arrow (`孭仔燈`) rendering, stage transition handoffs, hover diagnostics, and PNG export.
  - **Method of Control (MOC)** stage phasing diagrams, customizable **Junction Flow Diagram** layout editor, and **HK TC 509 (1017–1029)** standard SVG lane road markings.
  - **3-Step Visual Quick Junction Builder** (`快速起路口`), Live Auto-Balance & Zero-Demand guardrails, Guided 4-step wizard, Expert Table view, Worked Sample library (`J3380`, `J1361`, `J3101`), Side-by-Side Scenario Comparison, Bilingual UI (English / 繁體中文), and browser `localStorage` persistence + JSON project import/export.
- **Reports & Exports**:
  - Formula-backed **Excel (`.xlsx`)** calculation sheet export (recalculating `y`, `S`, saturation flow, CPM `Y`, and `R.C.` live in spreadsheets).
  - **Print / PDF Engineering Report (`A4 / A3 Landscape`, `Standard / Compact`)** with deterministic sheet pagination and fit-to-page SVG sizing.

## Local Development

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run Vitest unit & Excel/diagram verification suite
npx tsc --noEmit # TypeScript type check
npm run build    # Build production static site into ./dist
```

## Contact & Disclaimer

- Bug reports & feedback: [`tekthp2@gmail.com`](mailto:tekthp2@gmail.com)
- **Disclaimer:** This tool is provided for traffic engineering estimation, option comparison, and educational reference only. It is not an official government or authority publication.
