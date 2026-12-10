# Block 05 — UI Architecture & Design System Specification

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Repository:** `C:\Users\TANOOJ\OneDrive\Desktop\Smart Hostel`  
**Phase:** Block 05 — Complete Frontend Application, Role-Based Portals & Dashboards  

---

## 1. Visual Identity & Brand Direction

HostelFlow delivers a modern, high-contrast, operationally focused software interface designed for mission-critical institutional operations (campus security, turnstiles, wardens, dining halls, and general ledger accounting).

### 1.1 Brand Palette
- **Primary Navy / Slate Foundation:**
  - Background Dark: `#0f172a` (Slate 900)
  - Card Dark: `#151e2e` (Slate 850)
  - Background Light: `#f8fafc` (Slate 50)
  - Border Muted: `#e2e8f0` (Slate 200) / `#1e293b` (Slate 800)
- **Primary Brand Accents:**
  - Brand Blue Primary: `#2563eb` (Blue 600) / Hover: `#1d4ed8` (Blue 700)
  - Brand Blue Soft: `#eff6ff` (Blue 50)
- **Semantic Operational Colors:**
  - Ingress / Success / Clear: `#059669` (Emerald 600) / Soft: `#ecfdf5` (Emerald 50)
  - Warning / Curfew Caution: `#d97706` (Amber 600) / Soft: `#fffbeb` (Amber 50)
  - Egress / Alert / Violation: `#dc2626` (Red 600) / Soft: `#fef2f2` (Red 50)
  - Role Scopes / Policy Rules: `#7c3aed` (Purple 600) / Soft: `#f5f3ff` (Purple 50)

---

## 2. Reusable UI Component Library (`src/components/ui/*`)

All UI elements adhere to strict TypeScript interfaces with accessible contrast ratios and keyboard navigation.

| Component | Path | Key Capabilities |
|---|---|---|
| **`Button`** | `src/components/ui/Button.tsx` | 6 semantic variants (`primary`, `secondary`, `outline`, `danger`, `success`, `ghost`), 3 sizes (`sm`, `md`, `lg`), loading spinner indicator (`isLoading`), left/right icon slots. |
| **`Badge`** | `src/components/ui/Badge.tsx` | Status indicators for operational states (`info`, `success`, `warning`, `amber`, `danger`, `neutral`, `purple`). |
| **`Card`** | `src/components/ui/Card.tsx` | Modular card container with `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, and `CardFooter`. |
| **`Modal`** | `src/components/ui/Modal.tsx` | Accessible dialog with `Esc` key listener, scroll locking, backdrop blur, close button, and customizable width. |
| **`Table`** | `src/components/ui/Table.tsx` | Generic data table (`Table<T>`) supporting custom column cells, loading spinner rows, empty state icons, and pagination controls (`Previous` / `Next`). |
| **`Input` / `Select` / `Textarea`** | `src/components/ui/Input.tsx` | Standardized form fields with floating/top labels, validation error feedback text, and left/right icon slots. |
| **`MetricCard`** | `src/components/ui/MetricCard.tsx` | High-impact telemetry card with Lucide icons, key figures, descriptive subtitles, and trend percentage badges. |
| **`Tabs`** | `src/components/ui/Tabs.tsx` | Horizontal tab switcher with item counter badges and active border highlighting. |
| **`QrCodeDisplay`** | `src/components/ui/QrCodeDisplay.tsx` | High-fidelity deterministic SVG QR generator with 7x7 corner finder patterns, timing patterns, and dynamic matrix dots. |
| **`QrScanner`** | `src/components/ui/QrScanner.tsx` | Optical camera lens scanner supporting mobile back cameras (`environment`), live viewfinder laser animation, `BarcodeDetector` API decoding, scan debouncing, and manual token input fallback. |

---

## 3. Application Shell & Responsive Architecture

### 3.1 Layout Shell (`src/components/layout/AppShell.tsx`)
- **Desktop Layout:** Fixed left sidebar navigation (64px width) with sticky topbar and scrollable content workspace.
- **Mobile Responsive Drawer:** Slide-out navigation drawer toggled via the hamburger button on the topbar, complete with backdrop click-to-dismiss.
- **Offline Telemetry Banner:** Automatically listens for window `online` and `offline` events, displaying an alert banner when operating in disconnected turnstile mode.

### 3.2 Role-Based Sidebar (`src/components/layout/Sidebar.tsx`)
- Displays the active authenticated user's role badge and assigned operational scope (`GLOBAL`, `HOSTEL`, `GATE`).
- Renders strictly role-authorized links matching the active portal.
- Active route highlighting with left accent indicator.

### 3.3 Topbar (`src/components/layout/Topbar.tsx`)
- Quick role scope indicator.
- Real-time notification bell with dynamic unread counter badge.
- Interactive dropdown displaying the latest unread notifications with single-click "Mark all read".
- User avatar menu showing user name, email, role, and quick "Sign Out" button.
