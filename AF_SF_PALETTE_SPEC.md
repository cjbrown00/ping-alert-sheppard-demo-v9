<!-- Copyright (c) 2026 Christopher Brown. All rights reserved. Proprietary and confidential. -->
# Ping Alert Command — Air Force & Space Force + Stoplight Palette Specification

**Target Console:** Ping Alert — Sheppard AFB (82 TRW) Command Post Demonstration Console (`#view-home`, Daylight Light & Watch-Floor Dark)
**Standards Baseline:** MIL-STD-1472H (Alarm Salience & Color Coding) · ANSI/ISA-101 (HMI Neutral Standby & Alarm Rationing) · WCAG 2.2 AA (`>= 4.5:1` normal text, `>= 3.0:1` large text / UI boundaries / icons / focus rings; `>= 7.0:1` AAA dark ink on amber fills)

---

## 1. Core Palette Architecture

### 1.1 Air Force Core Palette (Daylight Light Mode Primary Structure)
Clean, low-glare command daylight architecture grounded in official USAF Ultramarine, Deep Navy, Silver/Steel, and Ice-White surfaces.

| Swatch Name | Hex | Role in Daylight Light Mode |
| --- | --- | --- |
| **Air Force Ultramarine Blue** | `#00308F` / `#00338D` | Primary operational CTA (`+ New Alert`), active navigation/chip ink, hover border (`#00308F`); global keyboard focus ring (`#00338D`). Hover deepens to `#00236B`. |
| **Air Force Deep Navy** | `#0B1F3F` | Primary body ink (`--ink-primary`), standby QRC button ink (`--standby-btn-ink`), high-legibility headlines. Secondary slate-navy ink `#2B3E59`. |
| **Air Force Silver / Steel** | `#CBD5E1` / `#8C9BA5` | `#CBD5E1` structural card/panel hairline borders (`--border`). Raw `#8C9BA5` fails 3:1 on white (`2.86:1`), so Light interactive borders darken along the same steel hue to `#5C6E7C` (`--border-strong`, `5.28:1` on `#FFFFFF`) and muted labels to `#4B5D6E` (`--ink-muted`, `6.80:1` on `#FFFFFF`). Exact `#8C9BA5` serves directly as `--border-strong` in Watch-Floor Dark (`4.76:1`–`6.30:1`). |
| **Ice-White Command Canvas** | `#F4F7FA` / `#FFFFFF` | `#F4F7FA` outer command canvas, elevated QRC cards, and neutral standby QRC buttons; `#FFFFFF` topbar, primary tier cards, inputs, and shift dock; `#F8FAFC` sidebar; `#EBF0F5` subtle wells/health cells. |

### 1.2 Space Force Core Palette (Watch-Floor Dark Mode + Digital Accents)
Low-luminance orbital dark surfaces engineered for dim command posts, paired with high-salience Delta Blue / Orbital Cyan digital accents that remain chromatically orthogonal to stoplight Red, Amber, and Green.

| Swatch Name | Hex | Role in Watch-Floor Dark Mode & Digital Accents |
| --- | --- | --- |
| **Deep Space Midnight** | `#0B1020` / `#0E1629` | `#0B1020` outer command canvas, recessed inputs, map base, and dark ink on cyan Product Tour fills; `#0E1629` topbar, sidebar, and shift dock. |
| **Orbital Slate** | `#162238` / `#1E2E4A` | `#162238` primary tier cards; `#1E2E4A` elevated QRC cards; `#1A2842` subtle inset wells/health cells; `#223352` neutral standby QRC buttons (hover `#263B5E`); `#2A3D5E` structural hairline dividers. |
| **Delta Silver / Platinum** | `#D6DEE8` | Secondary typography (`--ink-secondary`, `10.02:1`–`13.28:1`), paired with `#F1F5F9` starlight primary ink and `#9AAABE` muted ink (`>= 5.74:1`). |
| **Space Force Delta Blue / Orbital Cyan** | `#009FDF` / `#38BDF8` | Product Tour standout button fill (`#009FDF` with `#0B1020` ink = `6.33:1`, hover `#38BDF8` with `#0B1020` ink = `8.84:1`) in **both** themes; Watch-Floor Dark keyboard focus ring (`--cobalt-focus: #38BDF8`), active nav/chip ink (`--cobalt-ink: #38BDF8`), standby QRC hover border (`#38BDF8`), and dark selection tint (`rgba(0, 159, 223, 0.18)`). Dark primary CTA (`+ New Alert`) uses luminous bridge cobalt `#0070D2` (`4.94:1` white ink, `3.65:1` boundary on `#0E1629`). |

### 1.3 Standard Stoplight Accent & Emphasis System (Strictly Operational)
Red, Amber, and Green are **strictly rationed** to operational status, priority badges, alarm salience, channel readiness, and critical actions. They are **never** used for decorative chrome, navigation, primary non-alarm CTAs, selection/focus rings, the Product Tour button, or neutral standby QRC launch buttons.

| Semantic State | Light Mode Hexes | Watch-Floor Dark Hexes | Strict Usage Scope |
| --- | --- | --- | --- |
| **Red — Critical / Life-Safety / Emergency / Offline** | Accent/Fill/Border `#C81E1E` · Hover `#9B1616` · Ink `#881313` · Tint `#FEF2F2` | Accent/Border `#EF4444` · Fill `#DC2626` (hover `#C81E1E`) · Ink `#FECACA` · Tint `#2D1119` | P1 active incidents, Tier 1 CAP/fault cards, offline/fault health cells, `FPCON: DELTA`, Needs Assistance escalations, `Issue All Clear` / critical confirmation CTAs. |
| **Amber / Yellow — Caution / Watch / Elevated FPCON / Degraded** | Text/Accent/Border `#B45309` · Indicator & Fill `#F59E0B` · Fill Ink `#111827` (`8.26:1`) · Tint `#FFFBEB` | Accent/Border/Fill `#F59E0B` · Fill Ink `#111827` (`8.26:1`) · Ink `#FDE68A` · Tint `#2B1C06` | Degraded survivability/relay cells, DDIL failover warnings, `FPCON: CHARLIE` (elevated posture), pending log review, P2/CAP amber action buttons, Emergency Override tags. |
| **Green — Nominal / Armed / Operational / All Clear** | Dot/Border `#15803D` · Ink `#166534` · Tint `#F0FDF4` | Dot/Border `#22C55E` · Ink `#4ADE80` · Tint `#0C2618` | Channel/system readiness dots & `Healthy` / `All systems operational` labels, `All Clear — No Immediate Issues` bar, `LIVE OPS — STANDBY` armed dot, met timing gates, passed weekly test. |

### 1.4 Exercise Mode Guardrail (Unmistakable Purple — Zero Stoplight Bleed)
- **Light Mode:** `#6D28D9` strong action fills (`--ex-strong`), `#7C3AED` perimeter/accent/border (`--ex-accent`, `--ex-border`), `#4C1D95` ink (`--ex-ink`), `#F5F3FF` surface (`--ex-bg`), hatched `#EDE9FE`/`#DDD6FE` topbar (`--ex-hatch`).
- **Watch-Floor Dark:** `#8B5CF6` family — `#8B5CF6` borders (`--ex-border`) & selection wash (`rgba(139, 92, 246, 0.22)`), `#A78BFA` high-visibility perimeter/accents (`--ex-accent`), `#7C3AED` strong fills (`--ex-strong`), `#EDE9FE` ink (`--ex-ink`), `#231442` / `#311B5C` surface & hatch.
- **Guardrail:** When `html[data-mode="exercise"]` is active, all topbar, standby strip, QRC card, active exercise alert, and channel-blocked cues shift exclusively to Purple; stoplight Red/Amber/Green never bleed into Exercise styling.

---

## 2. Human Factors & Alarm Salience Rationale

- **ANSI/ISA-101 Alarm Rationing (Neutral Standby Baseline):** Under ISA-101 high-performance HMI doctrine, a quiet watch floor must read as calm, low-chroma neutral structure so abnormal states require zero cognitive search. By building Daylight Light entirely on Ice-White (`#F4F7FA` / `#FFFFFF`), Air Force Silver/Steel (`#CBD5E1` / `#5C6E7C`), and Air Force Deep Navy (`#0B1F3F`) — and Watch-Floor Dark on Deep Space Midnight (`#0B1020` / `#0E1629`), Orbital Slate (`#162238` / `#1E2E4A`), and Delta Silver (`#D6DEE8`) — the six standby QRC quick-launch cards, topbar chrome, navigation, and baseline `FPCON: BRAVO` remain strictly achromatic/cool-neutral.
- **MIL-STD-1472H Alarm Salience (Pre-Attentive Pop-Out):** MIL-STD-1472H requires high-priority visual alarms to achieve immediate pre-attentive figure-ground separation through redundant color, shape (`▲` P1 / `◆` P2 / `⬡` Exercise), and luminance contrast. Because the Air Force + Space Force chrome occupies only the cool achromatic-to-blue spectrum, stoplight Red (`#C81E1E` / `#EF4444`) and Amber (`#B45309` / `#F59E0B`) sit on the opposite warm side of the chromaticity diagram — causing an inbound CAP Tornado Warning, Giant Voice Pole 9 fault, elevated `FPCON: CHARLIE`/`DELTA`, or active P1 incident to pop out instantaneously in `< 200 ms` peripheral scan.
- **Orthogonal Interactive & Tour Signifiers:** Primary navigation and `+ New Alert` use deep Air Force Ultramarine (`#00308F` light / `#0070D2` dark), while the Product Tour standout button and dark-mode focus/selection use Space Force Delta Blue / Orbital Cyan (`#009FDF` / `#38BDF8`). Both stay strictly inside the blue-cyan quadrant, preserving clean separation from stoplight Green (`142°`), Amber (`38°`), Red (`0°`), and Exercise Purple (`263°`).

---

## 3. Complete CSS Custom Property Mapping (`:root` & `html[data-theme="dark"]`)

All 60 existing CSS custom properties are preserved and remapped below, plus 3 additive helper tokens (`--cobalt-border`, `--warn-fill`, `--warn-fill-ink`) introduced to eliminate hard-coded RGBA/hex rules and enforce `>= 7:1` dark ink on amber fills.

| CSS Custom Property | Original Light | New Light (AF + Stoplight) | Original Dark | New Dark (SF + Stoplight) | Role |
| --- | --- | --- | --- | --- | --- |
| `--font-sans` | System sans stack | *(unchanged)* | *(inherited)* | *(inherited)* | UI typography |
| `--font-mono` | System mono stack | *(unchanged)* | *(inherited)* | *(inherited)* | Tabular clocks, IDs, QRC codes |
| `--bg-canvas` | `#EEF4F8` | `#F4F7FA` | `#0A111F` | `#0B1020` | Outer Command Canvas |
| `--bg-sidebar` | `#F9FCFE` | `#F8FAFC` | `#0E1729` | `#0E1629` | Left navigation rail |
| `--bg-topbar` | `#FFFFFF` | `#FFFFFF` | `#0E1729` | `#0E1629` | 56px Topbar & 44px Shift Dock |
| `--bg-card` | `#FFFFFF` | `#FFFFFF` | `#121D31` | `#162238` | Tier panels & primary cards |
| `--bg-card-elev` | `#F6FAFD` | `#F4F7FA` | `#17243C` | `#1E2E4A` | QRC cards, modal headers, FPCON BRAVO |
| `--bg-subtle` | `#EDF3F8` | `#EBF0F5` | `#19263E` | `#1A2842` | Health cells, chips, scheduled rows, mode track |
| `--bg-input` | `#FFFFFF` | `#FFFFFF` | `#0B1322` | `#0B1020` | Text inputs, search, selects |
| `--border` | `#D2DFEC` | `#CBD5E1` | `#253552` | `#2A3D5E` | Structural hairline dividers |
| `--border-strong` | `#64748B` | `#5C6E7C` | `#637898` | `#8C9BA5` | Interactive control borders (`>= 3:1`) |
| `--ink-primary` | `#0F172A` | `#0B1F3F` | `#F1F5F9` | `#F1F5F9` | Primary headlines & labels |
| `--ink-secondary` | `#334155` | `#2B3E59` | `#D1DCE8` | `#D6DEE8` | Secondary metadata & nav links |
| `--ink-muted` | `#475569` | `#4B5D6E` | `#98A9C0` | `#9AAABE` | Subtitles, timestamps, section headers |
| `--standby-btn-bg` | `#F4F8FC` | `#F4F7FA` | `#1B2A44` | `#223352` | Neutral standby QRC launch button fill |
| `--standby-btn-ink` | `#0F172A` | `#0B1F3F` | `#F8FAFC` | `#F1F5F9` | Neutral standby QRC button label |
| `--standby-btn-border` | `#64748B` | `#5C6E7C` | `#687E9E` | `#8C9BA5` | Neutral standby QRC button border |
| `--standby-btn-hover-bg` | `#E6F0FD` | `#E4ECF8` | `#233556` | `#263B5E` | Standby QRC button hover fill |
| `--standby-btn-hover-border` | `#1D4ED8` | `#00308F` | `#60A5FA` | `#38BDF8` | Standby QRC button hover border |
| `--cobalt` | `#2563EB` | `#00308F` | `#2563EB` | `#0070D2` | Primary operational CTA (`+ New Alert`) |
| `--cobalt-hover` | `#1D4ED8` | `#00236B` | `#1D4ED8` | `#0274D8` | Primary CTA hover |
| `--cobalt-focus` | `#1D4ED8` | `#00338D` | `#60A5FA` | `#38BDF8` | Global keyboard `:focus-visible` ring |
| `--cobalt-soft` | `rgba(37, 99, 235, 0.10)` | `rgba(0, 48, 143, 0.09)` | `rgba(59, 130, 246, 0.18)` | `rgba(0, 159, 223, 0.18)` | Active nav / filter chip / pill wash |
| `--cobalt-ink` | `#1D4ED8` | `#00308F` | `#93C5FD` | `#38BDF8` | Active nav / chip / link ink |
| `--cobalt-border` *(new)* | *(hardcoded `rgba(37,99,235,0.28)`)* | `rgba(0, 48, 143, 0.28)` | *(hardcoded)* | `rgba(56, 189, 248, 0.45)` | Active sidebar item border |
| `--tour-accent` | `#0F766E` | `#006B99` | `#2DD4BF` | `#38BDF8` | Tour spotlight ring, dots, card top bar |
| `--tour-bg` | `#0F766E` | `#009FDF` | `#0F766E` | `#009FDF` | Product Tour button fill (SF Delta Blue) |
| `--tour-bg-hover` | `#115E59` | `#38BDF8` | `#115E59` | `#38BDF8` | Product Tour button hover (Orbital Cyan) |
| `--tour-border` | `#0D645D` | `#006B99` | `#2DD4BF` | `#38BDF8` | Product Tour button boundary (`>= 3:1`) |
| `--tour-ink` | `#FFFFFF` | `#0B1020` | `#FFFFFF` | `#0B1020` | Product Tour button ink (`6.33:1` / `8.84:1`) |
| `--tour-focus` | `#0F766E` | `#006B99` | `#5EEAD4` | `#7DD3FC` | Product Tour `:focus-visible` ring |
| `--tour-soft` | `#E6F7F5` | `#E0F4FC` | `#103538` | `#0C2A40` | Tour badge / paused pill surface |
| `--tour-soft-ink` | `#115E59` | `#005276` | `#5EEAD4` | `#7DD3FC` | Tour badge / paused pill text |
| `--crit-accent` | `#DC2626` | `#C81E1E` | `#F87171` | `#EF4444` | Stoplight Red indicator dot & accent bar |
| `--crit-text` | `#C81E1E` | `#C81E1E` | `#F87171` | `#F87171` | Stoplight Red **text** (e.g., Accountability "Needs Assistance" KPI count); dark value raised from `#EF4444` (3.61:1 on `#1E2E4A`) to `#F87171` for >= 4.5:1. `#EF4444` stays on dark dots/borders/accents |
| `--crit-fill` | `#B91C1C` | `#C81E1E` | `#DC2626` | `#DC2626` | Stoplight Red critical CTA fill |
| `--crit-fill-hover` | `#991B1B` | `#9B1616` | `#B91C1C` | `#C81E1E` | Stoplight Red critical CTA hover |
| `--crit-bg` | `#FEF2F2` | `#FEF2F2` | `#331218` | `#2D1119` | Critical card / FPCON DELTA / fault tint |
| `--crit-bg-soft` | `rgba(220, 38, 38, 0.08)` | `rgba(200, 30, 30, 0.08)` | `rgba(248, 113, 113, 0.14)` | `rgba(239, 68, 68, 0.16)` | Urgent follow-up chip tint |
| `--crit-ink` | `#7F1D1D` | `#881313` | `#FECACA` | `#FECACA` | Critical text on `--crit-bg` / `--crit-bg-soft` |
| `--crit-border` | `#EF4444` | `#C81E1E` | `#EF4444` | `#EF4444` | Critical card / pill / CTA border |
| `--warn-accent` | `#B45309` | `#B45309` | `#F59E0B` | `#F59E0B` | Stoplight Amber bar / border / indicator |
| `--warn-fill` *(new)* | *(used `--warn-accent`)* | `#F59E0B` | *(used `--warn-accent`)* | `#F59E0B` | Stoplight Amber fill CTA & dot core |
| `--warn-fill-ink` *(new)* | *(hardcoded `#FFFFFF`)* | `#111827` | *(hardcoded `#0F172A`)* | `#111827` | Dark ink on `#F59E0B` amber fills (`8.26:1`) |
| `--warn-bg` | `#FFFBEB` | `#FFFBEB` | `#311F06` | `#2B1C06` | Caution / Degraded / FPCON CHARLIE tint |
| `--warn-bg-soft` | `rgba(180, 83, 9, 0.09)` | `rgba(180, 83, 9, 0.09)` | `rgba(245, 158, 11, 0.14)` | `rgba(245, 158, 11, 0.15)` | Soft amber highlight wash |
| `--warn-ink` | `#78350F` | `#B45309` | `#FDE68A` | `#FDE68A` | Caution text on `--warn-bg` & Shift Dock |
| `--warn-border` | `#D97706` | `#B45309` | `#D97706` | `#F59E0B` | Caution / Degraded / FPCON CHARLIE border |
| `--ok-dot` | `#15803D` | `#15803D` | `#4ADE80` | `#22C55E` | Stoplight Green readiness indicator dot |
| `--ok-ink` | `#166534` | `#166534` | `#86EFAC` | `#4ADE80` | Nominal / Healthy / All Clear text |
| `--ok-bg` | `#F0FDF4` | `#F0FDF4` | `#0D2618` | `#0C2618` | All Clear status banner surface |
| `--ok-bg-soft` | `rgba(21, 128, 61, 0.09)` | `rgba(21, 128, 61, 0.09)` | `rgba(74, 222, 128, 0.12)` | `rgba(34, 197, 94, 0.14)` | Nominal pill / met gate tint |
| `--ok-border` | `#16A34A` | `#15803D` | `#22C55E` | `#22C55E` | Nominal pill / All Clear border |
| `--ex-accent` | `#7C3AED` | `#7C3AED` | `#A78BFA` | `#A78BFA` | Exercise 3px perimeter, left bars, dots |
| `--ex-strong` | `#6D28D9` | `#6D28D9` | `#7C3AED` | `#7C3AED` | Exercise primary CTA & active mode fill |
| `--ex-bg` | `#F5F3FF` | `#F5F3FF` | `#241442` | `#231442` | Exercise banner & sandbox card tint |
| `--ex-bg-soft` | `rgba(124, 58, 237, 0.12)` | `rgba(124, 58, 237, 0.11)` | `rgba(167, 139, 250, 0.18)` | `rgba(139, 92, 246, 0.22)` | Exercise active sidebar / chip wash |
| `--ex-ink` | `#4C1D95` | `#4C1D95` | `#EDE9FE` | `#EDE9FE` | Exercise text on `--ex-bg` / `--ex-hatch` |
| `--ex-border` | `#7C3AED` | `#7C3AED` | `#A78BFA` | `#8B5CF6` | Exercise dashed/solid borders (`#8B5CF6` dark) |
| `--ex-hatch` | `#EDE9FE`/`#E2D9FE` 45° | `#EDE9FE`/`#DDD6FE` 45° | `#241442`/`#301C58` 45° | `#231442`/`#311B5C` 45° | Exercise Cue #1 hatched topbar |
| `--radius-sm/md/lg` | `6px` / `8px` / `10px` | *(unchanged)* | *(inherited)* | *(inherited)* | Corner radii (layout preserved) |
| `--shadow-modal` | `0 20px 50px rgba(15,23,42,0.22)` | `0 20px 50px rgba(11,31,63,0.22)` | `0 24px 64px rgba(0,0,0,0.58)` | `0 24px 64px rgba(5,8,18,0.64)` | Modal elevation shadow |

---

## 4. Exact WCAG 2.2 AA Contrast Ratio Audit (Computed via Relative Luminance)

All ratios below are computed directly using the WCAG 2.2 sRGB relative luminance formula (`L = 0.2126 R + 0.7152 G + 0.0722 B`, `CR = (L1 + 0.05) / (L2 + 0.05)`), including alpha-composited `rgba()` tints over their actual underlying backgrounds. **Result: 53/53 pairs PASS in Daylight Light and 53/53 pairs PASS in Watch-Floor Dark (0 failures).**

| Command Home Component / Foreground-Background Pair | Criterion | Daylight Light Pair | Light CR | Watch-Floor Dark Pair | Dark CR | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Primary text on Command Canvas | `>= 4.5:1` | `#0B1F3F` / `#F4F7FA` | **15.24:1** | `#F1F5F9` / `#0B1020` | **17.28:1** | PASS |
| Primary text on Topbar / Tier Card | `>= 4.5:1` | `#0B1F3F` / `#FFFFFF` | **16.38:1** | `#F1F5F9` / `#162238` | **14.52:1** | PASS |
| Primary text on Topbar / Sidebar (dark `#0E1629`) | `>= 4.5:1` | `#0B1F3F` / `#F8FAFC` | **15.66:1** | `#F1F5F9` / `#0E1629` | **16.45:1** | PASS |
| Primary text on QRC Card (`--bg-card-elev`) | `>= 4.5:1` | `#0B1F3F` / `#F4F7FA` | **15.24:1** | `#F1F5F9` / `#1E2E4A` | **12.41:1** | PASS |
| Primary text on Subtle well / Health cell | `>= 4.5:1` | `#0B1F3F` / `#EBF0F5` | **14.29:1** | `#F1F5F9` / `#1A2842` | **13.44:1** | PASS |
| Secondary text on Sidebar | `>= 4.5:1` | `#2B3E59` / `#F8FAFC` | **10.37:1** | `#D6DEE8` / `#0E1629` | **13.28:1** | PASS |
| Secondary text on QRC Card meta | `>= 4.5:1` | `#2B3E59` / `#F4F7FA` | **10.09:1** | `#D6DEE8` / `#1E2E4A` | **10.02:1** | PASS |
| Secondary text on Subtle / Health cell | `>= 4.5:1` | `#2B3E59` / `#EBF0F5` | **9.46:1** | `#D6DEE8` / `#1A2842` | **10.85:1** | PASS |
| Muted text on Topbar / Card | `>= 4.5:1` | `#4B5D6E` / `#FFFFFF` | **6.80:1** | `#9AAABE` / `#0E1629` | **7.61:1** | PASS |
| Muted text on Sidebar | `>= 4.5:1` | `#4B5D6E` / `#F8FAFC` | **6.50:1** | `#9AAABE` / `#0E1629` | **7.61:1** | PASS |
| Muted text on QRC Card (`--bg-card-elev`) | `>= 4.5:1` | `#4B5D6E` / `#F4F7FA` | **6.32:1** | `#9AAABE` / `#1E2E4A` | **5.74:1** | PASS |
| Muted text on Subtle well | `>= 4.5:1` | `#4B5D6E` / `#EBF0F5` | **5.93:1** | `#9AAABE` / `#1A2842` | **6.22:1** | PASS |
| Interactive control border (`--border-strong`) on Topbar | `>= 3.0:1` | `#5C6E7C` / `#FFFFFF` | **5.28:1** | `#8C9BA5` / `#0E1629` | **6.30:1** | PASS |
| Interactive control border (`--border-strong`) on Card | `>= 3.0:1` | `#5C6E7C` / `#FFFFFF` | **5.28:1** | `#8C9BA5` / `#162238` | **5.57:1** | PASS |
| Interactive control border (`--border-strong`) on QRC Card | `>= 3.0:1` | `#5C6E7C` / `#F4F7FA` | **4.91:1** | `#8C9BA5` / `#1E2E4A` | **4.76:1** | PASS |
| Standby QRC launch button text on button bg | `>= 4.5:1` | `#0B1F3F` / `#F4F7FA` | **15.24:1** | `#F1F5F9` / `#223352` | **11.52:1** | PASS |
| Standby QRC launch button text on hover bg | `>= 4.5:1` | `#0B1F3F` / `#E4ECF8` | **13.77:1** | `#F1F5F9` / `#263B5E` | **10.25:1** | PASS |
| Standby QRC button border on QRC card | `>= 3.0:1` | `#5C6E7C` / `#F4F7FA` | **4.91:1** | `#8C9BA5` / `#1E2E4A` | **4.76:1** | PASS |
| Standby QRC button hover border on QRC card | `>= 3.0:1` | `#00308F` / `#F4F7FA` | **10.73:1** | `#38BDF8` / `#1E2E4A` | **6.35:1** | PASS |
| Primary CTA (`+ New Alert`) text on `--cobalt` | `>= 4.5:1` | `#FFFFFF` / `#00308F` | **11.54:1** | `#FFFFFF` / `#0070D2` | **4.94:1** | PASS |
| Primary CTA (`+ New Alert`) hover text | `>= 4.5:1` | `#FFFFFF` / `#00236B` | **14.46:1** | `#FFFFFF` / `#0274D8` | **4.67:1** | PASS |
| Primary CTA (`+ New Alert`) boundary on Topbar | `>= 3.0:1` | `#00308F` / `#FFFFFF` | **11.54:1** | `#0070D2` / `#0E1629` | **3.65:1** | PASS |
| Global focus ring (`--cobalt-focus`) on Topbar | `>= 3.0:1` | `#00338D` / `#FFFFFF` | **11.30:1** | `#38BDF8` / `#0E1629` | **8.41:1** | PASS |
| Global focus ring (`--cobalt-focus`) on Card | `>= 3.0:1` | `#00338D` / `#FFFFFF` | **11.30:1** | `#38BDF8` / `#162238` | **7.43:1** | PASS |
| Active sidebar nav ink on `--cobalt-soft` | `>= 4.5:1` | `#00308F` / `#E2E8F2` | **9.38:1** | `#38BDF8` / `#0B2F4A` | **6.45:1** | PASS |
| Active QRC series chip ink on `--cobalt-soft` | `>= 4.5:1` | `#00308F` / `#E8ECF5` | **9.75:1** | `#38BDF8` / `#123856` | **5.68:1** | PASS |
| Product Tour CTA ink on `--tour-bg` (`#009FDF`) | `>= 4.5:1` | `#0B1020` / `#009FDF` | **6.33:1** | `#0B1020` / `#009FDF` | **6.33:1** | PASS |
| Product Tour CTA hover ink on `#38BDF8` | `>= 4.5:1` | `#0B1020` / `#38BDF8` | **8.84:1** | `#0B1020` / `#38BDF8` | **8.84:1** | PASS |
| Product Tour CTA border on Topbar | `>= 3.0:1` | `#006B99` / `#FFFFFF` | **5.89:1** | `#38BDF8` / `#0E1629` | **8.41:1** | PASS |
| Product Tour focus ring on Topbar | `>= 3.0:1` | `#006B99` / `#FFFFFF` | **5.89:1** | `#7DD3FC` / `#0E1629` | **10.81:1** | PASS |
| Product Tour badge/paused pill ink on `--tour-soft` | `>= 4.5:1` | `#005276` / `#E0F4FC` | **7.50:1** | `#7DD3FC` / `#0C2A40` | **8.86:1** | PASS |
| Stoplight Red CTA text (`Issue All Clear` / Tier 1) | `>= 4.5:1` | `#FFFFFF` / `#C81E1E` | **5.74:1** | `#FFFFFF` / `#DC2626` | **4.83:1** | PASS |
| Stoplight Red CTA boundary on Card | `>= 3.0:1` | `#C81E1E` / `#FFFFFF` | **5.74:1** | `#DC2626` / `#162238` | **3.29:1** | PASS |
| Stoplight Red ink on `--crit-bg` (Issue / `FPCON: DELTA`) | `>= 4.5:1` | `#881313` / `#FEF2F2` | **8.93:1** | `#FECACA` / `#2D1119` | **12.04:1** | PASS |
| Stoplight Red ink on `--crit-bg-soft` (Follow-up urgent) | `>= 4.5:1` | `#881313` / `#FBEDED` | **8.58:1** | `#FECACA` / `#39273A` | **9.52:1** | PASS |
| Stoplight Red dot/border (`--crit-accent`) on Card | `>= 3.0:1` | `#C81E1E` / `#FFFFFF` | **5.74:1** | `#EF4444` / `#162238` | **4.23:1** | PASS |
| Stoplight Red text (`--crit-text`) on Elevated card `#1E2E4A` / Card `#162238` | `>= 4.5:1` | `#C81E1E` / `#FFFFFF` | **5.74:1** | `#F87171` / `#1E2E4A` (`4.91:1`) · `#F87171` / `#162238` (`5.75:1`) | **4.91:1** min | PASS |
| Stoplight Red dot/border (`--crit-accent`) on `--crit-bg` | `>= 3.0:1` | `#C81E1E` / `#FEF2F2` | **5.24:1** | `#EF4444` / `#2D1119` | **4.63:1** | PASS |
| Stoplight Amber text (`--warn-ink`) on `--warn-bg` (`FPCON: CHARLIE` / Degraded) | `>= 4.5:1` | `#B45309` / `#FFFBEB` | **4.84:1** | `#FDE68A` / `#2B1C06` | **13.26:1** | PASS |
| Stoplight Amber text (`--warn-ink`) on Shift Dock | `>= 4.5:1` | `#B45309` / `#FFFFFF` | **5.02:1** | `#FDE68A` / `#0E1629` | **14.47:1** | PASS |
| Stoplight Amber fill CTA (`--warn-fill-ink` / `--warn-fill`) | `>= 7.0:1` | `#111827` / `#F59E0B` | **8.26:1** | `#111827` / `#F59E0B` | **8.26:1** | PASS |
| Stoplight Amber border/dot ring (`--warn-border`) on Card | `>= 3.0:1` | `#B45309` / `#FFFFFF` | **5.02:1** | `#F59E0B` / `#162238` | **7.41:1** | PASS |
| Stoplight Amber border/dot ring (`--warn-border`) on `--warn-bg` | `>= 3.0:1` | `#B45309` / `#FFFBEB` | **4.84:1** | `#F59E0B` / `#2B1C06` | **7.69:1** | PASS |
| Stoplight Green text (`--ok-ink`) on `--ok-bg` (All Clear) | `>= 4.5:1` | `#166534` / `#F0FDF4` | **6.81:1** | `#4ADE80` / `#0C2618` | **9.23:1** | PASS |
| Stoplight Green text (`--ok-ink`) on Health cell (Subtle) | `>= 4.5:1` | `#166534` / `#EBF0F5` | **6.22:1** | `#4ADE80` / `#1A2842` | **8.45:1** | PASS |
| Stoplight Green text (`--ok-ink`) on `--ok-bg-soft` (Pill / Gate) | `>= 4.5:1` | `#166534` / `#EAF4EE` | **6.34:1** | `#4ADE80` / `#18393D` | **7.12:1** | PASS |
| Stoplight Green text (`--ok-ink`) on Shift Dock | `>= 4.5:1` | `#166534` / `#FFFFFF` | **7.13:1** | `#4ADE80` / `#0E1629` | **10.34:1** | PASS |
| Stoplight Green dot (`--ok-dot`) on Health cell (Subtle) | `>= 3.0:1` | `#15803D` / `#EBF0F5` | **4.37:1** | `#22C55E` / `#1A2842` | **6.46:1** | PASS |
| Stoplight Green dot (`--ok-dot`) on Standby strip (Card) | `>= 3.0:1` | `#15803D` / `#FFFFFF` | **5.02:1** | `#22C55E` / `#162238` | **6.98:1** | PASS |
| Exercise CTA (`#FFFFFF` on `--ex-strong`) | `>= 4.5:1` | `#FFFFFF` / `#6D28D9` | **7.10:1** | `#FFFFFF` / `#7C3AED` | **5.70:1** | PASS |
| Exercise CTA boundary on Topbar | `>= 3.0:1` | `#6D28D9` / `#FFFFFF` | **7.10:1** | `#7C3AED` / `#0E1629` | **3.16:1** | PASS |
| Exercise ink (`--ex-ink`) on `--ex-bg` | `>= 4.5:1` | `#4C1D95` / `#F5F3FF` | **9.99:1** | `#EDE9FE` / `#231442` | **14.15:1** | PASS |
| Exercise ink (`--ex-ink`) on `--ex-hatch` (darker stripe) | `>= 4.5:1` | `#4C1D95` / `#DDD6FE` | **7.89:1** | `#EDE9FE` / `#311B5C` | **12.27:1** | PASS |
| Exercise ink (`--ex-ink`) on `--ex-bg-soft` (Sidebar active) | `>= 4.5:1` | `#4C1D95` / `#EAE5FA` | **8.91:1** | `#EDE9FE` / `#2A2556` | **11.81:1** | PASS |
| Exercise border (`--ex-border`) on Card / `--ex-bg` | `>= 3.0:1` | `#7C3AED` / `#FFFFFF` (`5.70:1`) | **5.20:1** min | `#8B5CF6` / `#162238` (`3.76:1`) | **3.76:1** min | PASS |

---

## 5. Flagged Candidate Pairs & WCAG Remediation Log

During contrast verification, 9 naive raw-hex pairings failed WCAG 2.2 AA and were systematically corrected before implementation:

| Flagged Candidate Pair | Computed CR | Required | Remediation Applied |
| --- | --- | --- | --- |
| `#FFFFFF` text on Space Force Delta Blue `#009FDF` (Product Tour) | **2.99:1** (FAIL) | `>= 4.5:1` | Switched `--tour-ink` to Deep Space Midnight `#0B1020` -> **6.33:1** (`8.84:1` on `#38BDF8` hover). |
| `#009FDF` border on Light Topbar `#FFFFFF` | **2.99:1** (FAIL) | `>= 3.0:1` | Set Light `--tour-border`, `--tour-accent`, and `--tour-focus` to `#006B99` -> **5.89:1** on `#FFFFFF`. |
| Air Force Silver `#8C9BA5` on `#FFFFFF` / `#F4F7FA` | **2.86:1** / **2.66:1** (FAIL) | `>= 3.0:1` / `4.5:1` | Reserved exact `#8C9BA5` for Dark `--border-strong` (`4.76:1`–`6.30:1`); darkened Light steel to `#5C6E7C` (`--border-strong`, `5.28:1`) and `#4B5D6E` (`--ink-muted`, `6.80:1`). |
| Stoplight Amber `#F59E0B` indicator/border on `#FFFFFF` / `#FFFBEB` | **2.15:1** / **2.07:1** (FAIL) | `>= 3.0:1` | Kept `#F59E0B` for amber fill CTAs (`#111827` ink = `8.26:1`) and `.dot-warn` core, paired with `#B45309` `--warn-border` (`5.02:1` on `#FFFFFF`, `4.84:1` on `#FFFBEB`) and inset ring on `.dot-warn` in Light mode. |
| `#FFFFFF` text on Dark Stoplight Red `#EF4444` | **3.76:1** (FAIL) | `>= 4.5:1` | Kept `#EF4444` strictly for dark dots/borders/accents (`4.23:1`–`4.79:1`) and set dark `--crit-fill` CTA fill to `#DC2626` -> **4.83:1** white text & **3.29:1** boundary on `#162238`. |
| Light Red `#C81E1E` button fill directly on Dark Card `#162238` | **2.77:1** (FAIL) | `>= 3.0:1` | Used `#DC2626` (`3.29:1`) with `1px solid var(--crit-border)` (`#EF4444`, `4.23:1`) for dark critical CTAs. |
| Light Green `#15803D` text on Subtle Health Cell `#EBF0F5` / `--ok-bg-soft` | **4.37:1** / **4.46:1** (FAIL) | `>= 4.5:1` | Kept `#15803D` for `--ok-dot` & `--ok-border` (`>= 4.37:1` UI PASS) and set Light `--ok-ink` to `#166534` -> **6.22:1** on `#EBF0F5` and **6.34:1** on `--ok-bg-soft`. |
| Air Force Ultramarine `#00308F` CTA fill on Dark Topbar `#0E1629` | **1.56:1** (FAIL) | `>= 3.0:1` | Used `#00308F` in Daylight Light (`11.54:1`) and bridged Dark `--cobalt` to `#0070D2` -> **3.65:1** boundary on `#0E1629` and **4.94:1** `#FFFFFF` text. |
| `#FFFFFF` text on Dark Exercise `#8B5CF6` | **4.23:1** (FAIL) | `>= 4.5:1` | Used `#8B5CF6` for dark Exercise borders (`3.76:1`–`4.26:1`) and selection washes, and `#7C3AED` for `--ex-strong` white-text CTAs -> **5.70:1**. |


## 6. Post-Approval Contrast Fix (Dec 23, 2026)

- Added `--crit-text` (Light `#C81E1E`, Watch-Floor Dark `#F87171`) and pointed the Accountability "Needs Assistance" KPI count (`color:var(--crit-accent)` -> `color:var(--crit-text)`) at it. Dark-mode ratio on `#1E2E4A`: `#EF4444` 3.61:1 (FAIL) -> `#F87171` 4.91:1 (PASS). Dark `--crit-accent` / `--crit-border` remain `#EF4444` for status dots, borders, and accents.
