---
version: alpha
name: Apple
description: |
  Apple's design system embodies understated elegance and functional minimalism.
  The visual language prioritizes whitespace, clean typography, and a neutral
  palette punctuated by a bold primary blue that commands attention without
  overwhelming. Surfaces are calm and expansive, with subtle color gradations
  that provide hierarchy through restraint rather than contrast. The system
  favors generous padding, refined type treatment, and soft rounded corners on
  interactive elements, creating an interface that feels approachable yet
  premium. Photography and product imagery serve as the primary visual
  storytellers, with the interface receding to support rather than compete.
  Motion and depth are suggested through opacity shifts and subtle scale changes
  rather than aggressive shadows—the aesthetic is one of confident simplicity
  and technological sophistication.
source:
  url: "https://apple.com"
  pagesAnalyzed: 6
  extractedAt: 2026-11-12
  tokensMeasured: true
colors:
  primary: "#0071E3"
  accent: "#2997FF"
  canvas: "#FFFFFF"
  surface: "#F5F5F7"
  on-primary: "#FFFFFF"
  ink: "#000000"
  body: "#1D1D1F"
  muted: "#F5F5F7"
  hairline: "#D2D2D7"
  accent-1: "#0066CC"
  accent-2: "#B64400"
  accent-3: "#00224D"
  neutral-1: "#333336"
  neutral-2: "#E8E8ED"
  neutral-3: "#6E6E73"
typography:
  display-xl:
    fontFamily: "SF Pro Display"
    fontSize: 80px
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: -1.2px
  display-lg:
    fontFamily: "SF Pro Display"
    fontSize: 64px
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: -0.58px
  display-md:
    fontFamily: "SF Pro Display"
    fontSize: 56px
    fontWeight: 600
    lineHeight: 1.07
    letterSpacing: -0.28px
  display-sm:
    fontFamily: "SF Pro Display"
    fontSize: 48px
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: -0.14px
  display-xs:
    fontFamily: "SF Pro Display"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: 0px
  heading-xl:
    fontFamily: "SF Pro Display"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.13
    letterSpacing: 0.13px
  heading-lg:
    fontFamily: "SF Pro Display"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 1.14
    letterSpacing: 0.2px
  heading-lg-strong:
    fontFamily: "SF Pro Display"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.14
    letterSpacing: 0.2px
  heading-md:
    fontFamily: "SF Pro Display"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.17
    letterSpacing: 0.22px
  heading-sm:
    fontFamily: "SF Pro Display"
    fontSize: 19px
    fontWeight: 600
    lineHeight: 1.21
    letterSpacing: 0.23px
  heading-xs:
    fontFamily: "SF Pro Text"
    fontSize: 14.04px
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: -0.12px
  body-md:
    fontFamily: "SF Pro Text"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.18
    letterSpacing: -0.37px
  body-md-strong:
    fontFamily: "SF Pro Text"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.47
    letterSpacing: -0.37px
  body-sm:
    fontFamily: "SF Pro Text"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.29
    letterSpacing: -0.22px
  body-sm-strong:
    fontFamily: "SF Pro Text"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.29
    letterSpacing: -0.22px
  body-xs:
    fontFamily: "SF Pro Text"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1
    letterSpacing: -0.12px
  body-xs-loose:
    fontFamily: "SF Pro Text"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.33
    letterSpacing: -0.12px
  button:
    fontFamily: "SF Pro Text"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 2.41
    letterSpacing: 0px
  caption-sm:
    fontFamily: "SF Pro Text"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: -0.12px
  caption-xs:
    fontFamily: "SF Pro Text"
    fontSize: 10px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.08px
rounded:
  none: 0px
  xs: 8px
  sm: 11px
  md: 28px
  full: 9999px
spacing:
  xxs: 8px
  xs: 12px
  sm: 16px
  md: 20px
  lg: 24px
  xl: 28px
  xxl: 32px
  xxxl: 36px
  section: 40px
  band: 44px
elevationStrategy: color-blocking
themes:
  derived: dark   # the other theme is the site's measured palette
  light:
    bg: "#FFFFFF"
    surface: "#F5F5F7"
    surfaceRaised: "#EBEBED"
    text: "#000000"
    textMuted: "#1D1D1F"
    border: "#D2D2D7"
    accent: "#0071E3"
    accentFg: "#FFFFFF"
    focusRing: "#0071E3"
    elevation: shadow
  dark:
    bg: "#090F16"
    surface: "#181D24"
    surfaceRaised: "#242930"
    text: "#F5F9FE"
    textMuted: "#9BA0A6"
    border: "#30353B"
    accent: "#007BF7"
    accentFg: "#0B0B0C"
    focusRing: "#0071E3"
    elevation: "border+surface"
components:
  button-filled:
    typography: "{typography.button}"
    textColor: "rgba(255, 255, 255, 0.92)"
    border: "3px solid rgba(255, 255, 255, 0.08)"
    height: 42px
    padding: "0px 14px 0px 14px"
    rounded: "{rounded.sm}"
    backgroundColor: "rgb(22, 22, 23)"
  button-primary:
    typography: "{typography.body-md}"
    textColor: "{colors.on-primary}"
    height: 20px
    padding: "11px 21px 11px 21px"
    rounded: 980px
    backgroundColor: "{colors.primary}"
  button-filled-sm:
    typography: "{typography.body-sm}"
    textColor: "{colors.ink}"
    height: 36px
    padding: "8px 15px 8px 15px"
    rounded: "{rounded.xs}"
    backgroundColor: "{colors.surface}"
  button-primary-sm:
    typography: "{typography.body-sm}"
    textColor: "{colors.on-primary}"
    height: 18px
    padding: "8px 15px 8px 15px"
    rounded: 980px
    backgroundColor: "{colors.primary}"
  button-icon:
    textColor: "{colors.body}"
    height: 36px
    fontSize: 17px
    fontFamily: "SF Pro Text"
    fontWeight: 400
    lineHeight: 1.47
    rounded: "50%"
    backgroundColor: "rgba(66, 66, 69, 0.72)"
  button-icon-sm:
    textColor: "rgba(0, 0, 0, 0.48)"
    height: 24px
    fontSize: 17px
    fontFamily: "SF Pro Text"
    fontWeight: 400
    lineHeight: 1.47
    rounded: "50%"
    backgroundColor: "rgba(210, 210, 215, 0.64)"
  card:
    typography: "{typography.body-xs-loose}"
    textColor: "rgba(0, 0, 0, 0.56)"
  card-2:
    textColor: "rgba(0, 0, 0, 0.88)"
    fontSize: 17px
    fontFamily: "SF Pro Text"
    fontWeight: 400
    lineHeight: 1.47
    rounded: "{rounded.md}"
    backgroundColor: "{colors.surface}"
  navigation:
    textColor: "{colors.body}"
    height: 44px
    fontSize: 17px
    fontFamily: "SF Pro Text"
    fontWeight: 400
    lineHeight: 1.47
    backgroundColor: "rgba(29, 29, 31, 0.8)"
  navigation-2:
    textColor: "{colors.body}"
    height: 44px
    fontSize: 17px
    fontFamily: "SF Pro Text"
    fontWeight: 400
    lineHeight: 1.47
  footer:
    typography: "{typography.body-xs-loose}"
    textColor: "rgba(0, 0, 0, 0.56)"
    backgroundColor: "{colors.surface}"
  link:
    textColor: "{colors.accent}"
    fontSize: 17px
    fontFamily: "SF Pro Text"
    fontWeight: 400
    lineHeight: 1.47
    backgroundColor: "{colors.ink}"
  link-lg:
    textColor: "{colors.accent}"
    fontSize: 17px
    fontFamily: "SF Pro Text"
    fontWeight: 400
    lineHeight: 1.47
  badge-text:
    typography: "{typography.caption-sm}"
    textColor: "{colors.accent-2}"
    height: 16px
states:
  button-focus-visible:
    target: button
    state: focus-visible
    opacity: 1
  link-hover:
    target: link
    state: hover
    textDecoration: none
  link-focus:
    target: link
    state: focus
    outline: none
  nav-hover:
    target: nav
    state: hover
    opacity: 1
  button-hover:
    target: button
    state: hover
    opacity: 1
  button-active:
    target: button
    state: active
    outline: none
  other-hover:
    target: other
    state: hover
    textColor: "{colors.ink}"
  link-focus-visible:
    target: link
    state: focus-visible
    outline: none
  other-focus:
    target: other
    state: focus
    outline: none
  link-disabled:
    target: link
    state: disabled
    textDecoration: none
  card-hover:
    target: card
    state: hover
    textDecoration: none
  other-focus-visible:
    target: other
    state: focus-visible
    outline: none
  other-active:
    target: other
    state: active
    outline: none
  input-focus:
    target: input
    state: focus
    outline: none
  link-active:
    target: link
    state: active
    textDecoration: none
  other-disabled:
    target: other
    state: disabled
    textDecoration: none
  card-focus-visible:
    target: card
    state: focus-visible
    outline: none
  button-disabled:
    target: button
    state: disabled
    opacity: 0.32
breakpoints:
  - width: 375
    containerWidth: 343
    gridColumns: 3
    navLinksVisible: 14
    menuToggleVisible: true
    headingPx: 32
    bodyPx: 17
    sectionPaddingX: 0
  - width: 768
    containerWidth: 736
    gridColumns: 3
    navLinksVisible: 3
    menuToggleVisible: true
    headingPx: 48
    bodyPx: 17
    sectionPaddingX: 12
  - width: 1024
    containerWidth: 980
    gridColumns: 3
    navLinksVisible: 78
    menuToggleVisible: true
    headingPx: 48
    bodyPx: 17
    sectionPaddingX: 12
  - width: 1280
    containerWidth: 980
    gridColumns: 3
    navLinksVisible: 78
    menuToggleVisible: true
    headingPx: 56
    bodyPx: 17
    sectionPaddingX: 12
  - width: 1440
    containerWidth: 980
    gridColumns: 3
    navLinksVisible: 78
    menuToggleVisible: true
    headingPx: 56
    bodyPx: 17
    sectionPaddingX: 12
coverage:
  statesFound: 114
  gradientsFound: 0
  rolesUnassigned: 6
  archetypesUnnamed: 0
  archetypesDetected: 0
  responsiveMeasured: true
  stylesheetsBlocked: true
  semanticRampDeclared: false
---

# Design System Inspired by Apple

## 1. Visual Theme & Atmosphere

Apple's design system embodies understated elegance and functional minimalism. The visual language prioritizes whitespace, clean typography, and a neutral palette punctuated by a bold primary blue that commands attention without overwhelming. Surfaces are calm and expansive, with subtle color gradations that provide hierarchy through restraint rather than contrast. The system favors generous padding, refined type treatment, and soft rounded corners on interactive elements, creating an interface that feels approachable yet premium. Photography and product imagery serve as the primary visual storytellers, with the interface receding to support rather than compete. Motion and depth are suggested through opacity shifts and subtle scale changes rather than aggressive shadows—the aesthetic is one of confident simplicity and technological sophistication.

**Key Characteristics**

- Minimalist neutral palette with strategic blue accents
- Generous whitespace and breathing room between elements
- Refined sans-serif typography with generous line heights
- Pill-shaped primary buttons (`{rounded.full}` — 9999px) contrasting with sharp cards (`{rounded.none}` — 0px)
- Flat, color-blocking depth strategy with single subtle shadow tier
- Responsive grid that gracefully adapts from mobile to desktop without layout collapse
- Focus states use `2px solid` outline in brand primary blue (`#0071E3`)
- Interaction feedback through opacity, subtle scaling, and underline rather than color shift

## 2. Color Palette & Roles

### Primary

- **Brand Primary** (`{colors.primary}` — `#0071E3`): Primary call-to-action buttons, link text on dark backgrounds, active states, and focus outlines. The core brand accent.
- **Accent Secondary** (`{colors.accent}` — `#2997FF`): Secondary accent used in hero bands and decorative elements; slightly lighter and more vibrant than primary.

### Accent Colors (Decorative)

- **Decorative Accent 1** (`{colors.accent-1}` — `#0066CC`): No measured role; appears in decorative contexts only.
- **Decorative Accent 2** (`{colors.accent-2}` — `#B64400`): No measured role; appears in badge and decorative text contexts only.
- **Decorative Accent 3** (`{colors.accent-3}` — `#00224D`): No measured role; appears in dark thematic backgrounds only.

### Neutral Scale

- **Canvas / On Primary** (`{colors.canvas}` — `#FFFFFF`): Default page background; used as label and text color on brand-primary surfaces.
- **Surface / Muted** (`{colors.surface}` — `#F5F5F7`): Card, panel, and footer background; subtle secondary surface.
- **Neutral Secondary** (`{colors.neutral-2}` — `#E8E8ED`): Additional neutral surface tier.
- **Ink / Headings** (`{colors.ink}` — `#000000`): Primary heading text and maximum contrast elements.
- **Body** (`{colors.body}` — `#1D1D1F`): Body copy and standard text content.
- **Neutral Tertiary** (`{colors.neutral-1}` — `#333336`): Mid-tone neutral for secondary text contexts.
- **Neutral Muted** (`{colors.neutral-3}` — `#6E6E73`): Muted secondary and disabled text.

### Hairline & Borders

- **Hairline** (`{colors.hairline}` — `#D2D2D7`): 1px dividers, borders, and subtle separators between content zones.

## 3. Typography Rules

### Font Family

**Primary:** SF Pro Display (headings and display sizes; font-stack: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)

**Secondary:** SF Pro Text (body, buttons, and UI text; font-stack: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)

### Hierarchy

| Role | Font | Size | Weight | Line Height | Letter Spacing | Notes |
|---|---|---|---|---|---|---|
| Display XL | SF Pro Display | 80px | 600 | 1.05 | -1.2px | Hero / largest headlines |
| Display LG | SF Pro Display | 64px | 600 | 1.06 | -0.58px | Major section headers |
| Display MD | SF Pro Display | 56px | 600 | 1.07 | -0.28px | Large page titles |
| Display SM | SF Pro Display | 48px | 600 | 1.08 | -0.14px | Section headers |
| Display XS | SF Pro Display | 40px | 600 | 1.1 | 0px | Sub-section headers |
| Heading XL | SF Pro Display | 32px | 600 | 1.13 | 0.13px | Large subheading |
| Heading LG Strong | SF Pro Display | 28px | 600 | 1.14 | 0.2px | Prominent headings |
| Heading LG | SF Pro Display | 28px | 400 | 1.14 | 0.2px | Regular subheading |
| Heading MD | SF Pro Display | 24px | 600 | 1.17 | 0.22px | Card titles / subsections |
| Heading SM | SF Pro Display | 19px | 600 | 1.21 | 0.23px | Minor section headers |
| Heading XS | SF Pro Display | 14.04px | 600 | 1.33 | -0.12px | Small emphasis text |
| Body MD Strong | SF Pro Text | 17px | 600 | 1.47 | -0.37px | Emphasized body text |
| Body MD | SF Pro Text | 17px | 400 | 1.18 | -0.37px | Default body copy; buttons |
| Body SM Strong | SF Pro Text | 14px | 600 | 1.29 | -0.22px | Emphasized secondary text |
| Body SM | SF Pro Text | 14px | 400 | 1.29 | -0.22px | Secondary body copy |
| Caption SM | SF Pro Text | 12px | 600 | 1.33 | -0.12px | List items; captions |
| Caption XS | SF Pro Text | 10px | 600 | 1.2 | -0.08px | Fine-print captions |
| Body XS | SF Pro Text | 12px | 400 | 1 | -0.12px | Links; minimal text |
| Body XS Loose | SF Pro Text | 12px | 400 | 1.33 | -0.12px | Loose-line links / lists |

### Principles

- **Tracking:** Negative letter-spacing is applied progressively to display sizes (80px through 32px range), creating a premium, tightly-set appearance. Body and smaller sizes maintain tighter but positive letter-spacing.
- **Line Height:** Large displays use compact line heights (1.05–1.1) for impact; body copy expands to 1.18–1.47 for readability. Captions and small text compress slightly (1 – 1.33).
- **Weight Contrast:** Semibold (600) is reserved for headings, badges, and emphasis; body is consistently regular (400) except where explicitly marked `-strong`.
- **Typography Scales by Context:** Font size, weight, and spacing work in concert—no single axis varies independently.

## 4. Component Stylings

### Buttons

**Primary Button**
- Font: `{typography.body-md}` (17px, 400, line-height 1.18)
- Color: `#FFFFFF` (rgba(255, 255, 255, 1))
- Background: `{colors.primary}` (`#0071E3`)
- Padding: `11px 21px`
- Height: `20px` (content height; total with padding ~42px)
- Border Radius: `{rounded.full}` (9999px — pill shape)
- Border: `1px solid transparent`
- Box Shadow: `none`
- **Hover:** opacity `1`, color inherits
- **Focus-Visible:** `2px solid #0071E3` outline
- **Active:** opacity `1`
- **Disabled:** opacity `var(--sk-button-disabled-opacity)` (~0.42)

**Primary Button Small**
- Font: `{typography.body-sm}` (14px, 400, line-height 1.18)
- Color: `#FFFFFF`
- Background: `{colors.primary}` (`#0071E3`)
- Padding: `8px 15px`
- Height: `18px`
- Border Radius: `{rounded.full}` (9999px)
- Border: `1px solid transparent`
- **Hover & Active:** opacity `1`
- **Disabled:** opacity `var(--sk-button-disabled-opacity)` (~0.32)

**Filled Button (Dark variant)**
- Font: `{typography.body-md}` (17px, 400, line-height 2.41)
- Color: `rgba(255, 255, 255, 0.92)`
- Background: `rgb(22, 22, 23)` (near-black)
- Padding: `0px 14px`
- Height: `42px`
- Border Radius: `{rounded.sm}` (11px)
- Border: `3px solid rgba(255, 255, 255, 0.08)` (subtle inner border)
- **Hover:** opacity `1`
- **Active:** color shift to `var(--sk-button-color-active)`

**Filled Button Small**
- Font: `{typography.body-sm}` (14px, 400, line-height 1.18)
- Color: `#000000`
- Background: `{colors.surface}` (`#F5F5F7`)
- Padding: `8px 15px`
- Height: `36px`
- Border Radius: `{rounded.xs}` (8px)
- Border: `1px solid transparent`

**Icon Button**
- Font: `{typography.body-md}` (17px, 400)
- Color: `{colors.body}` (`#1D1D1F`)
- Background: `rgba(66, 66, 69, 0.72)` (semi-transparent dark gray)
- Width & Height: `36px`
- Border Radius: `50%` (circle)
- Padding: `0px`
- **Hover:** opacity `1`, color shifts
- **Disabled:** opacity `var(--sk-button-disabled-opacity)`

**Icon Button Small**
- Font: `{typography.body-md}` (17px, 400)
- Color: `rgba(0, 0, 0, 0.48)`
- Background: `rgba(210, 210, 215, 0.64)` (light gray semi-transparent)
- Width & Height: `24px`
- Border Radius: `50%`

### Cards & Containers

**Card Default**
- Font: `{typography.body-xs}` (12px, 400, line-height 1)
- Color: `rgba(0, 0, 0, 0.56)` (muted text)
- Background: `transparent`
- Border Radius: `{rounded.none}` (0px — sharp corners)
- Padding: `0px`
- Border: `none`
- Box Shadow: `none`
- **Hover:** `text-decoration: none`
- **Focus-Visible:** outline removed

**Card with Background (default-2 variant)**
- Font: `{typography.body-md}` (17px, 400, line-height 1.47)
- Color: `rgba(0, 0, 0, 0.88)`
- Background: `{colors.surface}` (`#F5F5F7`)
- Width: `1260px` (measured; adapt to container)
- Height: `480px` (measured; varies by content)
- Border Radius: `{rounded.md}` (28px)
- Padding: `0px`
- **Hover:** `transform: scale(var(--card-element-scale))` (scale effect)
- **Focus-Visible:** `outlineColor: rgb(255,255,255)`, `outlineWidth: 6px`

### Navigation

**Primary Navigation**
- Font: `{typography.body-md}` (17px, 400, line-height 1.47)
- Color: `{colors.body}` (`#1D1D1F`)
- Background: `rgba(29, 29, 31, 0.8)` (semi-transparent dark)
- Height: `44px`
- Width: Full viewport width
- Border Radius: `{rounded.none}` (0px)
- Padding: `0px`
- **Hover:** color shifts; opacity `1`
- **Scrim Variant** (background: `transparent` on light page) – color adjusts to `#1D1D1F` when light context

**Secondary Navigation (no background)**
- Font: `{typography.body-md}` (17px, 400)
- Color: `{colors.body}` (`#1D1D1F`)
- Background: `transparent`
- Height: `44px`
- **Hover & Focus:** color shifts; underline on some contexts
- **Focus-Visible:** `2px solid var(--sk-focus-color, #0071E3)` outline

### Links

**Link Default**
- Font: `{typography.body-md}` (17px, 400, line-height 1.47)
- Color: `{colors.accent}` (`#2997FF`) on dark backgrounds; `{colors.primary}` (`#0066CC`) on light backgrounds
- Text Decoration: `none` (baseline)
- **Hover:** `text-decoration: underline`; color may shift per context
- **Focus-Visible:** `2px solid var(--sk-focus-color, #0071E3)` outline
- **Disabled:** `opacity: 0.42`; `text-decoration: none`
- **Active:** `text-decoration: none`

### Badge

**Badge Text**
- Font: `{typography.caption-sm}` (12px, 600, line-height 1.33)
- Color: `{colors.accent-2}` (`#B64400`) — decorative accent
- Background: `transparent`
- Border Radius: `{rounded.none}` (0px)
- Padding: `0px`

## 5. Layout Principles

### Spacing System

Base unit: `{spacing.xxs}` = 8px. All spacing derives from multiples of this unit:

- `{spacing.xxs}` = 8px — tightest internal padding on small components
- `{spacing.xs}` = 12px — gaps between grouped elements
- `{spacing.sm}` = 16px — standard component padding
- `{spacing.md}` = 20px — section internal padding
- `{spacing.lg}` = 24px — moderate section gaps
- `{spacing.xl}` = 28px — large section spacing
- `{spacing.xxl}` = 32px — major layout gaps
- `{spacing.xxxl}` = 36px — extra-large section breaks
- `{spacing.section}` = 40px — full-width section padding
- `{spacing.band}` = 44px — hero band / major container padding

**Usage Context:** Small components (buttons, inputs) use `{spacing.xs}`–`{spacing.sm}`; cards and panels use `{spacing.md}`–`{spacing.lg}`; full-width sections use `{spacing.section}` or `{spacing.band}`. Whitespace is generous—avoid stacking content densely.

### Grid & Container

- **Desktop Max Width:** `980px` (content column; consistent from 1024px viewport and above)
- **Tablet (768px):** `736px` content width, `{spacing.xs}` (12px) side padding
- **Mobile (375px):** `343px` content width, `0px` side padding (full bleed)
- **Column Strategy:** 3-column grid measured across breakpoints; adapts through reflow rather than column count change
- **Section Pattern:** Full-width colored bands with centered content container; no gutters between columns at mobile

### Whitespace Philosophy

Apple's design system treats whitespace as active. Content does not fill available space; instead, generous padding surrounds cards, sections, and text blocks. Vertical rhythm is maintained through consistent section gaps (`{spacing.section}` – `{spacing.band}`). Horizontal padding scales with viewport: mobile uses none (full bleed), tablet adds `{spacing.xs}`, desktop maintains centered container. The effect is calm, premium, and breathing—never cramped.

### Border Radius Scale

- `{rounded.none}` = 0px — cards, large containers, and modals (sharp, formal aesthetic)
- `{rounded.xs}` = 8px — small filled buttons, form inputs
- `{rounded.sm}` = 11px — medium buttons, secondary containers
- `{rounded.md}` = 28px — large cards, image corners, prominent containers
- `{rounded.full}` = 9999px — primary buttons, icon buttons, pill-shaped controls (interactive elements)

**Component Context Mapping:**
- **Cards:** `{rounded.none}` (0px)
- **Primary Buttons:** `{rounded.full}` (9999px)
- **Icon Buttons:** `50%` (circular)
- **Images:** `{rounded.md}` (28px)
- **Form Inputs:** `{rounded.xs}` (8px)
- **Filled Buttons:** `{rounded.sm}` (11px)

### Border Widths

- **Hairline:** `1px` — standard borders, dividers, underlines, link decorations
- **Medium:** `3px` — accent borders on filled dark buttons (inner rim effect); focus outlines use `2px`
- **Heavy (Focus):** `2px` outline — keyboard focus states; `4px` outline on input focus (special case)

## 6. Depth & Elevation

| Level | Treatment | Use |
|---|---|---|
| Flat | No shadow; background color defines surface | Cards, buttons, general UI |
| Modal Inset | `rgba(0, 0, 0, 0) 0px 0px 0px 1px inset` | Subtle modal inner border only |

**Shadow Philosophy:** Apple's design system employs a **color-blocking, flat depth strategy** rather than layered shadows. Depth is conveyed through surface color changes (`{colors.canvas}` → `{colors.surface}`) and opacity shifts. The single measured shadow is a minimal 1px inset border on modals, used to suggest a contained boundary. Hover and active states rely on opacity changes and subtle scale transforms (`scale(0.95)`, `scale(1.009)`) rather than shadow elevation. This keeps the interface clean and modern, avoiding the skeuomorphic depth cues of older design systems.

### Opacity Levels

- **Fully Transparent:** 0% (`0`)
- **Near Invisible:** 1% (`0.01`)
- **Disabled / Secondary:** 32%–42% (`0.32`–`0.42`) — used for disabled buttons, muted text, secondary UI
- **Subtle Background:** 36% (`0.36`)
- **Hover State:** 80% (`0.80`)
- **Medium Opacity:** 93% (`0.93`)
- **Fully Opaque:** 100% (`1.0`)

**Common Patterns:**
- Disabled buttons and links: `0.32` – `0.42`
- Icon button backgrounds: `0.64` – `0.72` (semi-transparent gray)
- Muted text: `0.48` – `0.56`
- Navigation bar backgrounds: `0.8`
- Hover overlays: `0.64` – `0.88`

### Z-index / Layering

- **Base Layers:** z-index `1`–`7` (cards, buttons, sections in document flow)
- **Dropdown / Floating:** z-index `30` (tooltips, dropdowns, floating menus)

The layering scale is intentionally shallow. No mega-high z-index values; depth is managed primarily through DOM order and stacking context, with only dropdowns and floating elements explicitly elevated. This prevents z-index wars and keeps focus management predictable.

## 7. Do's and Don'ts

### Do

- **Use the primary blue** (`{colors.primary}` — `#0071E3`) for all primary calls-to-action, links on dark backgrounds, and focus states. It is the brand anchor.
- **Apply pill-shaped buttons** (`{rounded.full}`) for primary CTAs and icon buttons; these are instantly recognizable as interactive.
- **Maintain generous whitespace** around content; Apple's system thrives on breathing room. Never cram text or buttons together.
- **Set focus outlines to `2px solid #0071E3`** on all interactive elements (buttons, links, inputs, cards). This is non-negotiable for accessibility and brand consistency.
- **Use `{colors.surface}`** (`#F5F5F7`) for secondary surfaces, cards, and panels to create clear visual hierarchy without introducing new colors.
- **Apply negative letter-spacing** to display sizes (80px–32px); this is a defining visual trait of the system and conveys premium quality.
- **Implement hover states via opacity and scale** (`scale(0.95)`, `scale(1.009)`, opacity shifts) rather than color changes. Subtlety is key.
- **Build grid layouts on a 3-column base** and reflow content at breakpoints rather than adding/removing columns. Content adapts gracefully.
- **Use `{typography.body-md}`** (17px) as the default body copy size. Smaller sizes are rare and reserved for captions and secondary text.
- **Test all interactive elements at mobile touch size** (minimum `44px` height/width for buttons; `36px` acceptable for icon-only buttons).

### Don't

- **Never use decorative accent colors** (`{colors.accent-1}`, `{colors.accent-2}`, `{colors.accent-3}`) for interactive elements or data-driven roles. These are ornamental only.
- **Do not invent new shadow depths.** The system has exactly one shadow (a 1px modal inset border). Flat or color-blocked depth is the rule.
- **Avoid sharp corners on interactive buttons.** Primary buttons are always `{rounded.full}` (pill); secondary filled buttons are `{rounded.sm}` (11px). No exceptions.
- **Do not mix font families within a single line.** SF Pro Display is for headings; SF Pro Text is for body and UI. Do not swap mid-sentence.
- **Never apply positive letter-spacing to body copy** or anything smaller than 24px. Keep spacing tight except where explicitly tracked in the scale (display sizes use negative tracking).
- **Avoid color-coded status indicators** without measured design intent. The system has no semantic error/success/warning palette; invent one only if your product requires it and document it clearly.
- **Do not overuse opacity for depth.** It is a tool for disabled/hover states, not a primary depth mechanism. Use color-blocking (surface changes) first.
- **Never disable focus outlines** for any interactive element, even on hover or active states. Keyboard users depend on them.
- **Avoid layouts narrower than `343px`** on mobile (375px viewport). This is the measured minimum content width and must be respected.
- **Do not stack shadows.** The system is flat. If you need visual separation, use border-top (`1px solid {colors.hairline}`) or background color changes instead.

## 8. Responsive Behavior

### Breakpoints

| Breakpoint | Viewport Width | Content Width | Section Padding-X | Nav Links Visible | Largest Heading | Body Font |
|---|---|---|---|---|---|---|
| Mobile | 375px | 343px | 0px | 14 links (menu toggle present) | 32px (`{typography.display-xs}`) | 17px (`{typography.body-md}`) |
| Tablet | 768px | 736px | 12px (`{spacing.xs}`) | 3 links (menu toggle present) | 48px (`{typography.display-sm}`) | 17px |
| Desktop (1024px+) | 1024px | 980px | 12px | 78 links (no toggle) | 48px | 17px |
| Desktop (1280px+) | 1280px | 980px | 12px | 78 links | 56px (`{typography.display-md}`) | 17px |
| Desktop (1440px+) | 1440px | 980px | 12px | 78 links | 56px | 17px |

**Key Changes Across Breakpoints:**
- **375px → 768px:** Section padding increases from 0px to 12px; heading size grows from 32px to 48px; nav collapses to menu toggle at 375px.
- **768px → 1024px:** No major layout shift; content width expands; nav expands to 3 visible links (toggle remains for secondary menu).
- **1024px → 1280px:** Largest heading grows to 56px; nav shows full 78 links; section padding remains 12px.
- **1280px+:** Stable; max content width (`980px`) is reached and maintained.

### Touch Targets

- **Minimum Interactive Height:** `44px` (buttons, links, list items)
- **Minimum Interactive Width:** `44px` (icon buttons, small controls)
- **Compact Icon Button:** `36px` (acceptable in dense UI; `24px` only for secondary micro-interactions)
- **Padding Around Touch Targets:** Minimum `{spacing.xs}` (12px) between adjacent interactive elements to prevent accidental taps
- **Link Hit Zone:** Full button height extends beyond text; do not rely on text size alone

### Collapsing Strategy

- **Typography:** Display sizes scale down (`80px` → `56px` → `48px` → `32px`) as viewport shrinks; body copy stays `17px` or reduces to `14px` only on micro-text.
- **Spacing:** Section gaps (`{spacing.section}` / `{spacing.band}`) are maintained across breakpoints; internal component padding is reduced on mobile (e.g., buttons use `8px 15px` instead of `11px 21px`).
- **Grid:** Content flows from 3-column grid to 1-column stack; column count does not change, but items reflow vertically.
- **Navigation:** Primary nav switches from full horizontal menu (desktop) to collapsed hamburger toggle (mobile / tablet).
- **Cards:** Hero card width (measured at `1260px`) is constrained to content width at each breakpoint; height and aspect ratio adapt via CSS or content reflow.
- **Containers:** Max content width (`980px`) is reached at 1024px and held; no wider layouts exist. On mobile, full viewport width minus `0px` padding.

## 9. Agent Prompt Guide

### Quick Color Reference

- **Primary CTA:** Brand Primary (`{colors.primary}` — `#0071E3`)
- **Secondary Accent:** Accent (`{colors.accent}` — `#2997FF`)
- **Page Background:** Canvas (`{colors.canvas}` — `#FFFFFF`)
- **Card & Panel Background:** Surface (`{colors.surface}` — `#F5F5F7`)
- **Heading & High-Contrast Text:** Ink (`{colors.ink}` — `#000000`)
- **Body Copy:** Body (`{colors.body}` — `#1D1D1F`)
- **Dividers & Borders:** Hairline (`{colors.hairline}` — `#D2D2D7`)
- **Muted / Secondary Text:** Neutral Muted (`{colors.neutral-3}` — `#6E6E73`)
- **Decorative Accents (no role):** Accent 1 (`#0066CC`), Accent 2 (`#B64400`), Accent 3 (`#00224D`)

### Iteration Guide

1. **All primary buttons are pill-shaped** (`border-radius: 9999px`) with brand primary background (`#0071E3`), white text, and `2px solid #0071E3` focus outline.

2. **Body copy is always `17px` (`{typography.body-md}`) at default weight (400).** Smaller sizes (14px, 12px, 10px) are reserved for secondary text, captions, and fine print.

3. **Display sizes (32px and above) use negative letter-spacing** per the typography table (`{typography.display-lg}`: -0.58px, `{typography.display-md}`: -0.28px, etc.). This is not optional; it is a signature trait.

4. **Depth comes from color-blocking and opacity, not shadows.** Use `{colors.surface}` for card backgrounds and opacity shifts for hover states. The only true shadow in the system is a 1px inset border on modals.

5. **Spacing between sections is generous:** `{spacing.section}` (40px) or `{spacing.band}` (44px). Never cram content. Mobile sections have zero side padding; tablet and desktop add `{spacing.xs}` (12px).

6. **Focus outlines are mandatory on all interactive elements.** Use `outline: 2px solid #0071E3` on buttons, links, inputs, and cards. Never remove or hide focus styles.

7. **Icons inside buttons are centered and unpadded** (`padding: 0px`). Icon buttons themselves are `36px` or `24px` (height = width) with circular border-radius (`50%`).

8. **Hover states use opacity and subtle scale** (`transform: scale(0.95)` on press; `opacity: 0.92` or `0.8` on hover). Do not change colors on hover; shift opacity instead.

9. **Navigation starts with a hamburger toggle on mobile** (375px). At 1024px and above, the full horizontal menu appears with 78 visible links (desktop-only).

10. **Cards and containers use either zero border-radius** (`{rounded.none}` — 0px) for a sharp, formal look, or `{rounded.md}` (28px) for softer, more prominent cards. No in-between rounding on main content containers.

## 10. Known Gaps

- **Semantic Status Colors:** The site does not declare error, success, warning, or info states in its extracted markup. No semantic color ramp was measured. If your product requires status indicators, define them separately and document them in a product-specific design spec.

- **Interaction States (Partial):** Extensive `:hover`, `:active`, `:focus-visible`, and `:disabled` states were extracted from the site's stylesheets. However, not all possible interaction contexts were observed (e.g., form validation states, loading states, multi-select toggles). Only the states listed in Section 4 and extracted from the stylesheet are guaranteed; others may not be part of the system.

- **Gradients & Decorative Meshes:** No gradients or decorative mesh backgrounds were found in the extracted token data. All surfaces are flat colors or semi-transparent overlays. Gradients, if used, are not systemic.

- **Light / Dark Mode:** The extraction covered the measured (live) design only. No dark-mode or theme-switching behavior was analyzed. If a dark mode exists on the live site, it was not included in this document.

- **Surfaces Behind Authentication:** The extraction analyzed 6 publicly accessible pages. Content behind login, account dashboards, or gated sections was not captured. If your implementation includes authenticated surfaces, they may require additional design specs.

- **Unassigned Decorative Colors:** Six color values were extracted but have no measured semantic role: `{colors.accent-1}` (`#0066CC`), `{colors.accent-2}` (`#B64400`), `{colors.accent-3}` (`#00224D`), `{colors.neutral-1}` (`#333336`), `{colors.neutral-2}` (`#E8E8ED`), `{colors.neutral-3}` (`#6E6E73`). These appear in specific contexts (badges, decorative bands, backgrounds) but are not assigned to semantic roles (e.g., "error," "success," "text"). Use them only where the site uses them; do not generalize them to new contexts.

- **Component Variants:** Only the component variants explicitly measured (button types, card types, nav types) are documented. Other possible variants (e.g., outlined buttons, segmented controls, tooltips, popovers, modals) were not observed in the extraction and are not covered here.

- **Animation & Motion:** No animation duration, easing curve, or motion library was extracted. The interaction states reference opacity and scale transforms, but no timing data was captured. Implement motion conservatively: respect `prefers-reduced-motion` and use subtle, fast transitions (100–200ms) for opacity and scale.

- **Accessibility & ARIA:** Focus outlines and keyboard behavior were inferred from stylesheets. Full ARIA labeling, screen-reader text, and live-region patterns are not documented here. Follow WCAG 2.1 AA standards and test with assistive technology.