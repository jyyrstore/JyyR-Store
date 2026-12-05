# Customer Dashboard Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reshape `/dashboard` to follow the reference's welcome, summary, and modular panel hierarchy while preserving JYYR-STORE data, theme, links, and behavior.

**Architecture:** Keep the existing Express controller and EJS data contract. Reorganize only the dashboard EJS sections and add page-scoped responsive CSS using the current theme tokens.

**Tech Stack:** CommonJS, Express, EJS, CSS.

**Spec:** `docs/superpowers/specs/2026-12-03-customer-dashboard-redesign-design.md`

## Global Constraints

- Do not change database queries, payment/order logic, authorization, or navigation behavior.
- Use only data already provided to `views/pages/dashboard.ejs`.
- Keep the layout responsive and compatible with the site's light and dark themes.
- Do not introduce CRM concepts such as projects, invoices, or client follow-ups.

## Review Focus

- Narrow/mobile widths: header actions and summary cards must fit without horizontal overflow.
- Empty orders, wallet activity, services, or announcements: preserve each existing empty state.
- Dashboard actions: preserve order links, deposit link, pagination, transaction-reference copying, and service links.
- Theme mode: new surfaces must use existing tokens so light and dark themes both remain legible.

---

### Task 1: Reorganize customer dashboard content

**Files:**
- Modify: `views/pages/dashboard.ejs`

**Interfaces:**
- Consumes: existing `profile`, `orders`, `ordersPagination`, `mutations`, `services`, and `announcements` render locals.
- Produces: semantic dashboard sections for welcome/actions, existing summary metrics, paired order and wallet panels, services, and announcements.

- [x] Keep the existing greeting username and primary actions, grouping them into a responsive dashboard header.
- [x] Keep the three existing metrics (total orders, total deposits, wallet balance) in a clearly labeled summary row.
- [x] Place recent orders and wallet activity in distinct panels while retaining their existing data, links, pagination, and copy-reference button.
- [x] Retain the services and announcement sections and their empty states.
- [x] Review each section for missing-data fallbacks and semantic heading order.

### Task 2: Apply responsive dashboard styling

**Files:**
- Modify: `public/css/pages.css`
- Modify: `public/css/responsive.css` only if existing global breakpoints cannot handle the new dashboard structure.

**Interfaces:**
- Consumes: the dashboard-specific semantic classes from Task 1 and the site's existing color, spacing, border, and radius tokens.
- Produces: source-inspired modular hierarchy with JYYR-STORE branding and mobile/tablet/desktop layouts.

- [x] Add styles scoped to `body[data-view="pages/dashboard"]` for the greeting header, action group, metric cards, and paired panels.
- [x] Preserve readable card density and existing transaction/order row behavior.
- [x] Add breakpoint adjustments for mobile and tablet layouts, avoiding horizontal overflow and keeping action targets usable.
- [ ] Inspect the rendered dashboard at narrow mobile, tablet, and desktop widths in both theme modes.

### Task 3: Review and verify the dashboard change

**Files:**
- Review: `views/pages/dashboard.ejs`
- Review: `public/css/pages.css`
- Review: `public/css/responsive.css` if modified

- [x] Confirm existing content and actions still use the original JYYR-STORE locals and URLs.
- [x] Run `git diff --check` and review the final diff for unintended controller or business-logic changes.
