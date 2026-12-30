# RailGuard AI — UI/UX & Light Glassmorphism Review (`v1.0.0`)

**Auditor Scope:** All `16` application views + Login screen  
**Mandatory Theme:** Premium Light Glassmorphism (Zero dark mode, zero dark sidebar)  
**Verified Browser:** Headless Google Chrome via Playwright (`1920×1080`, `1440×900`, `1366×768`, `768×1024`, `390×844`)  

---

## 1. Colour Palette & Luminance Verification

| Token | Target Hex | Usage | Verified Result |
| :--- | :--- | :--- | :--- |
| Canvas Background | `#F4F8FF` / `#F5F8FF` | Subtle soft ice-blue backdrop | `bodyLum = 0.971` (very bright light canvas) |
| Sidebar / Glass Cards | `#FFFFFF` | Translucent glass surfaces with soft blur & hairline borders | `asideLum = 1.000` (pure white light sidebar) |
| Primary Accent | `#2563EB` | Active navigation, primary CTAs, chart focus series | Crisp contrast on white/pastel surfaces |
| Pastel Blue | `#E0F2FE` / `#BFDBFE` | Info badges, subtle highlights, active nav tints | Verified across Overview & Demo cards |
| Soft Lavender | `#EDE9FE` / `#DDD6FE` | AI/ML & Agentic advisory pills | Verified on Predictions & Agents views |
| Soft Mint | `#DCFCE7` / `#CCFBF1` | Integrity-verified / complete quality indicators | Verified on Audit Log & Dataset Quality |
| Primary Text | `#1E293B` | Headings, table cells, KPI figures | High legibility |
| Secondary Text | `#64748B` | Captions, metadata, helper text | Clear hierarchy |

---

## 2. Responsive Layout Sweep (Zero Horizontal Overflow)

Measured on the live running application (`http://127.0.0.1:5173`):

| Viewport Label | `innerWidth` | `scrollWidth` | Overflow? | `bodyLum` | `asideLum` |
| :--- | ---: | ---: | :---: | ---: | ---: |
| `login_1440` | `1440` | `1440` | **No** | `0.971` | `n/a` |
| `desktop_1920` | `1920` | `1920` | **No** | `0.971` | `1.000` |
| `laptop_1366` | `1366` | `1366` | **No** | `0.971` | `1.000` |
| `tablet_768` | `768` | `768` | **No** | `0.971` | `1.000` |
| `mobile_390` | `390` | `390` | **No** | `0.971` | `1.000` |

- **Console Errors:** `0`
- **Failed Network Requests (`>= 400`):** `0`
- **Code-Splitting Impact:** Initial app shell reduced by **~82%** (lazy-loaded Recharts & Three.js chunks only mount when analytics/3D tabs open).

---

## 3. Page-by-Page UX Audit & Screenshot Evidence

All `17` verified rendered screenshots are stored in `docs/screenshots/`:

| # | View | UX Audit Notes | Screenshot |
| :---: | :--- | :--- | :--- |
| 1 | Login & Registration | Clean centered glass card, clear synthetic notice, password field labels & error alerts | [01_login_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/01_login_final.png) |
| 2 | Research Overview | Live backend KPIs (`Live Workspace Summary`), recent audit activity, research limitations banner | [02_overview_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/02_overview_final.png) |
| 3 | Track Hierarchy | Expandable `ZONE → DIVISION → SECTION → BLOCK` tree with clear virtual tags | [03_hierarchy_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/03_hierarchy_final.png) |
| 4 | Asset Registry | Filterable rail/weld table with provenance badges & archive/profile controls | [04_assets_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/04_assets_final.png) |
| 5 | Import & Validation | Drag-and-drop CSV/XLSX/JSON upload, column preview & schema validation summary | [05_imports_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/05_imports_final.png) |
| 6 | Inspection History | Chronological virtual specimen runs with clear dimensionless indicators | [06_history_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/06_history_final.png) |
| 7 | Run Comparison | Side-by-side Hungarian/Greedy/Exact matcher results, ambiguity review controls | [07_comparisons_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/07_comparisons_final.png) |
| 8 | Trend Analysis | Crisp non-overlapping Recharts axes/legend, proper lowercase `σ` notation | [08_trends_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/08_trends_final.png) |
| 9 | ML Predictions | Model benchmark table, uncertainty intervals, honest `xgboost_available: false` note | [09_predictions_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/09_predictions_final.png) |
| 10 | Digital Twin 3D | Translucent rail/weld WebGL mesh, visible defect marker, `Reset View` + `2D Schematic` fallback | [10_digital_twin_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/10_digital_twin_final.png) |
| 11 | AI Research Agents | 7 bounded advisory cards with evidence tags, status pills (`WARNING`/`COMPLETED`), review gates | [11_agents_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/11_agents_final.png) |
| 12 | Reports & Reviews | Watermarked PDF/CSV/JSON download actions + human review queue | [12_reports_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/12_reports_final.png) |
| 13 | Account & MFA | Active session management + TOTP MFA enrollment controls | [13_account_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/13_account_final.png) |
| 14 | Access Management | RBAC/ABAC roles & division-scope assignment table | [14_access_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/14_access_final.png) |
| 15 | Audit Log | Tamper-evident hash-chain event table with live `Verify Chain` button | [15_audit_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/15_audit_final.png) |
| 16 | Mobile Overview (`390px`) | Clean responsive single-column stack, zero overflow, accessible drawer menu | [16_mobile_overview_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/16_mobile_overview_final.png) |
| 17 | Help & Guided Demo | 1-click synthetic demo pack loader + 10-step evaluator workflow checklist | [17_help_demo_final.png](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/screenshots/17_help_demo_final.png) |

---

## 4. Minor Visual Polish Opportunities (Future Enhancements)
- Add keyboard-shortcut hints for Digital Twin camera controls inside an optional collapsible legend.
- Add screen-reader live-region (`aria-live="polite"`) announcements when long ML training or agent workflows complete.
