# DHANDLY — Brand Identity & Logo Package

## 1. Brand Overview
- **Brand Name:** DHANDLY
- **Tagline:** *Tell it what happened. It handles the business.*
- **Category:** SaaS / AI / Business Management / Digital Khata
- **Audience:** Neighbourhood retailers, wholesalers, distributors, and independent shop operators.
- **Core Brand Traits:** Trustworthy, Modern, Intelligent, Practical, Professional, Approachable, Reliable.

DHANDLY is an AI-powered, chat-first business operating system built to replace fragmented paper ledgers (*khata*) and complex accounting software with effortless conversational workflows.

---

## 2. Logo Concept & Design Philosophy
The DHANDLY identity pairs a custom geometric sans-serif wordmark with an ownable standalone **"D" monogram icon** engineered for instant legibility across mobile interfaces, invoices, and storefronts:

1. **Geometric "D" Monogram & Chat-First Inflection:** The outer frame forms a bold, balanced capital **D** constructed from a vertical ledger spine and a sweeping geometric bowl. The sharp bottom-left anchor (`6px` corner radius vs. `24px` top-left radius) introduces a subtle speech-bubble inflection symbolizing chat-first interaction without resorting to cliché chat-bot mascots.
2. **Structured Ledger Bars:** Two horizontal rounded bars inside the upper-left counter represent organized digital *khata* records, inventory entries, and structured business data.
3. **Completed Transaction Checkmark:** Anchoring the lower counter in Bright Accent (`#20C997`), a crisp upward checkmark signifies automated execution, reconciled payments, and business control.
4. **Custom Vector Wordmark:** The **DHANDLY** logotype is set in uppercase geometric sans-serif letterforms converted to pure vector outlines with calibrated optical tracking (`+72` units) and baseline-to-cap optical alignment against the icon mark.

---

## 3. Official Color Palette

| Role | Color Name | HEX | RGB | Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Dark / Wordmark** | Deep Navy | `#102A43` | `rgb(16, 42, 67)` | Primary wordmark on light surfaces, dark lockup backdrop, app tile fill |
| **Primary Brand Mark** | Primary Teal | `#0F9D8A` | `rgb(15, 157, 138)` | Outer geometric D-monogram and structured ledger bars |
| **Action / Completion Accent** | Bright Accent | `#20C997` | `rgb(32, 201, 151)` | Verification checkmark inside the icon; UI status & CTA highlights |
| **Light Surface / Reversed Type** | Pure White | `#FFFFFF` | `rgb(255, 255, 255)` | Reversed wordmark on dark backgrounds, clean presentation surfaces |
| **Dark UI Surface** | Dark Background | `#0B1220` | `rgb(11, 18, 32)` | Dark-mode product interfaces, night-theme headers, contrast containers |

---

## 4. Typography Recommendations
- **Logo Wordmark:** Custom geometric grotesque uppercase outlines (embedded directly as `<path>` geometry in all `.svg` files so no external font installation is required).
- **Primary UI & Marketing Typeface:** **Plus Jakarta Sans** or **Inter** (SemiBold `600` / Bold `700` for headings; Regular `400` / Medium `500` for body copy and conversational chat UI).
- **Tabular Financial Figures & Ledgers:** **JetBrains Mono** or **Inter** with `font-variant-numeric: tabular-nums` enabled for aligned currency columns, invoice totals, and stock counts.

---

## 5. Exported File Manifest (`DHANDLY_LOGO_PACKAGE/`)

| File | Format | Dimensions | Description |
| :--- | :--- | :--- | :--- |
| `01_primary_horizontal_dark.svg` | Vector SVG | `994 × 220` viewBox | Primary horizontal lockup (Teal icon + Deep Navy wordmark) on transparent canvas |
| `01_primary_horizontal_dark.png` | Transparent PNG | `2982 × 660 px` | High-resolution RGBA export of the primary horizontal lockup |
| `02_standalone_P_icon.svg` | Vector SVG | `256 × 256` viewBox | Standalone square app/favicon icon tile (`#102A43` rounded container + D-mark) |
| `02_standalone_P_icon.png` | Transparent PNG | `1024 × 1024 px` | High-resolution RGBA app icon export with transparent outer corners |
| `03_transparent_icon.png` | Transparent PNG | `1024 × 1024 px` | Pure uncontained D-monogram with genuine alpha transparency (no background shape) |
| `03_transparent_icon.svg` | Vector SVG | `256 × 256` viewBox | Pure uncontained vector D-monogram with no background rectangle |
| `04_white_background.png` | RGB PNG | `2982 × 660 px` | Full horizontal lockup on a solid `#FFFFFF` background |
| `04_white_background.svg` | Vector SVG | `994 × 220` viewBox | Full horizontal lockup with embedded `#FFFFFF` background |
| `05_dark_background.png` | RGB PNG | `2982 × 660 px` | Full horizontal lockup (`#FFFFFF` wordmark + Teal icon) on solid `#102A43` background |
| `05_dark_background.svg` | Vector SVG | `994 × 220` viewBox | Dark-background horizontal lockup with embedded `#102A43` background |
| `06_instagram_profile_icon.png` | RGB PNG | `1080 × 1080 px` | Social avatar master centered at 64% scale on `#102A43` for circular safe-cropping |
| `pixoraa_logo_pack_preview.png` | RGB PNG | `2400 × 1800 px` | Brand guideline contact sheet displaying all variations, safe zones, and color swatches |
| `README.md` | Markdown | — | Complete brand identity documentation and usage specifications |

---

## 6. Recommended Usage by Version
- **`01_primary_horizontal_dark` (`.svg` / `.png`):** Default website header navigation, SaaS web app top bar, pitch decks, PDF invoices, and digital documents with light or subtle off-white backgrounds.
- **`02_standalone_P_icon` (`.svg` / `.png`):** iOS/Android app launcher icons, browser favicons, PWA manifest icons, and compact sidebar switchers.
- **`03_transparent_icon` (`.png` / `.svg`):** Watermarks, custom UI badges, partner integration grids, and overlays on photography or custom brand surfaces.
- **`04_white_background` (`.png` / `.svg`):** Press kits, vendor portals, marketplace listings, and print templates requiring a guaranteed opaque white canvas.
- **`05_dark_background` (`.png` / `.svg`):** Dark-mode landing page heroes, footer banners, investor deck title slides, and dark social cover graphics.
- **`06_instagram_profile_icon.png`:** Instagram, WhatsApp Business, LinkedIn, X, and YouTube profile avatars where circular edge cropping occurs.

---

## 7. Minimum Logo Size
To preserve the clarity of the inner ledger bars and checkmark stroke:
- **Horizontal Lockup (`01`, `04`, `05`):** Minimum width of **`120 px`** on digital screens (`32 mm` in print).
- **Standalone Icon (`02`, `03`):** Minimum size of **`24 × 24 px`** for UI icons (`16 × 16 px` favicon simplified view; `32 × 32 px` standard toolbar icon).

---

## 8. Clear-Space Guidelines
Maintain an unobstructed buffer zone around all sides of the logo equal to **`0.5 × H`**, where **`H`** is the height of the **D** icon mark in the lockup (or `25%` of the icon width for standalone icon placements). No text, UI borders, badges, or competing graphics may enter this clear-space perimeter.

---

## 9. Background Compatibility Rules
- **Light Surfaces (`#FFFFFF`, `#F4F7FA`, `#F8FAFC`):** Use `01_primary_horizontal_dark` or `04_white_background`.
- **Dark Surfaces (`#102A43`, `#0B1220`, `#1E293B`):** Use `05_dark_background` (white wordmark + teal icon) or `03_transparent_icon`.
- **Teal / Mint Surfaces (`#0F9D8A`, `#20C997`):** Never place the full-color teal icon directly onto a teal background. Use a monochrome white (`#FFFFFF`) or Deep Navy (`#102A43`) single-color knock-out treatment.

---

## 10. Incorrect Logo Usage
Do **not**:
1. Stretch, compress, skew, or distort the aspect ratio of the icon or wordmark.
2. Rotate the icon or wordmark at arbitrary angles.
3. Recolor the icon or wordmark outside the approved brand palette (e.g., neon colors, unapproved gradients, or low-contrast grey-on-dark).
4. Add drop shadows, outer glows, bevels, 3D extrusions, or stroke outlines around the wordmark.
5. Rearrange the icon above, below, or to the right of the horizontal wordmark without an approved stacked lockup specification.
6. Substitute system fonts for the **DHANDLY** wordmark or alter its letter spacing.

---

## 11. Recommended Export Dimensions & Formats
- **Web & Product UI:** Always prefer **`.svg`** for crisp resolution independence at any DPI (`1x`, `2x`, `3x` Retina).
- **Presentations & Documents:** Use **`01_primary_horizontal_dark.png`** or **`04_white_background.png`** (`2982 × 660 px` at 300 DPI).
- **Mobile App Stores & Favicons:** Generate platform sizes (`16px`, `32px`, `180px`, `192px`, `512px`, `1024px`) directly from **`02_standalone_P_icon.svg`** or **`02_standalone_P_icon.png`**.
- **Social Avatars:** Upload **`06_instagram_profile_icon.png`** (`1080 × 1080 px`) directly without additional cropping.
