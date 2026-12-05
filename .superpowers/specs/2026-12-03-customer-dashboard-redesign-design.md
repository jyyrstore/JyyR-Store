# Customer Dashboard Redesign

## Intent

Adapt the customer dashboard at `/dashboard` to the reference CRM dashboard's clear greeting, KPI row, and modular two-column content layout. Preserve JYYR-STORE's brand, existing account data, navigation, and business rules.

## Goals

- Give the greeting and primary actions a clear place at the top.
- Present the existing order count, deposit total, and wallet balance as prominent summary cards.
- Organize recent orders and wallet activity into readable panels, followed by existing services and announcements.
- Keep the layout responsive and compatible with the site's light and dark themes.

## Non-goals and constraints

- Do not introduce CRM concepts such as projects, invoices, or client follow-ups.
- Do not change database queries, payment/order logic, authorization, or navigation behavior.
- Do not copy the reference repository's assets or source code; use its layout hierarchy as inspiration.
- Use only data already provided to `views/pages/dashboard.ejs`.

## Approaches

1. **Reference hierarchy with JYYR-STORE theme (recommended; defaulted after no preference response).** Reorganize the current sections into a welcome/action header, KPI row, paired order and wallet panels, then services and announcements. Reuse the site's current color and theme tokens. This reflects the requested reference while preserving the existing store identity and rules.
2. **Visual refresh only.** Keep the existing section order and update card styling and spacing. This is lower risk but less similar to the reference.
3. **Reference palette and layout.** Adopt the reference's warm cream and honey palette as well as its layout. This would conflict with the existing JYYR-STORE theme, so it is not recommended.

## Implementation calls

- Treat the reference's greeting, summary cards, and paired content panels as layout inspiration.
- Map those areas to JYYR-STORE's existing data: total orders, deposits, balance, recent orders, wallet activity, services, and announcements.
- Keep all existing links, pagination, copy-reference action, and empty states working.
- Use CSS scoped to `body[data-view="pages/dashboard"]` and existing theme variables where possible.

## Approval

Approved by the user on 2026-12-03. The selected approach is the recommended reference hierarchy with the existing JYYR-STORE theme.
