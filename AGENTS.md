# Repository Guidelines

## Project Structure & Module Organization

`server.js` boots the Express app. Application code lives in `src/`, organized by role: `routes` compose endpoints, `controllers` adapt HTTP requests, `services` hold business rules and integrations, `repositories` access data, and `validators` define input shapes. Shared configuration, middleware, and utilities are in their matching `src/` folders. EJS pages and partials are in `views/`; browser JavaScript, CSS, fonts, and images are in `public/`. Database migrations, policies, functions, triggers, and seeds are under `database/`. Tests are split into `tests/unit/`, `tests/integration/`, and `tests/security/`. Operational checks and setup scripts are in `scripts/`.

## Build, Test, and Development Commands

Use Node.js 24.x and `npm ci` to install the locked dependencies. Key commands:

- `npm run dev` starts the server with Node watch mode; `npm start` runs it normally.
- `npm run build` checks project structure and security contracts.
- `npm run lint` runs ESLint and fails on warnings.
- `npm test` runs unit, integration, and security tests; `npm run test:security` runs only security tests.
- `npm run verify` runs the project verification checks.
- `npm run migrate` applies database migrations; `npm run seed` loads seed data.

Copy `.env.example` to `.env` and use owner-provided values for local integrations. Live database, email, storage, and payment checks need configured services.

## Coding Style & Naming Conventions

Follow the existing CommonJS JavaScript style and ESLint configuration. Use lowercase kebab-case for backend filenames (for example, `payment-service.js`). Keep routes thin, controllers focused on HTTP adaptation, services responsible for business rules, and repositories responsible for data access. Prefer focused modules over catch-all files. Keep secrets in server-side environment variables; never commit credentials.

## Testing Guidelines

Name tests descriptively and place them in the folder matching their scope, using `*.test.js` (for example, `tests/unit/example.test.js`). Add relevant unit, integration, or security coverage for meaningful behavior changes. Run `npm test` and `npm run lint`; changes to project contracts should also update documentation.

## Commit & Pull Request Guidelines

Recent history uses descriptive subjects, often with Conventional Commit prefixes such as `feat:`, `fix:`, and `chore:`. Keep commits focused and explain the change. Pull requests should summarize behavior and rationale, link related issues when available, list verification performed, and include screenshots for visible UI changes. Authentication, authorization, payments, storage, webhooks, owner controls, and secrets need security review.
