# cos-calc

Business-agnostic cost, pricing, break-even, and multi-provider AI financial advisor web app built with React 19, Vite 6, Pure CSS, and Supabase (Postgres 17, Auth, and Edge Functions).

**Live Pilot:** https://cos-calc-app.netlify.app

`cos-calc` separates deterministic financial math from AI advisory: every unit cost, gross margin, sales percentage, and break-even target is calculated deterministically from your own data, while an optional pluggable AI advisor interprets those verified numbers to help with pricing, combos, and monthly strategy.

## Screenshots

| Sign In (EN/ES & Theme Toggle) | Summary & Break-Even Dashboard |
|--------------------------------|--------------------------------|
| ![Sign In](docs/screenshots/login.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| AI Financial Advisor & Operating Costs |
|----------------------------------------|
| ![AI Financial Advisor](docs/screenshots/advisor.png) |

## Quick Start

1. **Install dependencies (Node.js 22+):**
   ```bash
   git clone https://github.com/leoreyes07/cos-calc.git
   cd cos-calc
   npm install
   ```

2. **Create `.env.local` at the project root:**
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-supabase-publishable-key>
   # Optional: set to "true" to show public self-signup (defaults to false for closed pilots)
   # VITE_ALLOW_PUBLIC_SIGNUP=false
   ```

3. **Run locally and verify:**
   ```bash
   npm run dev
   npm test
   npm run build
   ```

## Core Features

| Module | What it does |
|--------|--------------|
| **Supplies** | Tracks raw ingredients and disposable packaging (`ingredient` vs `packaging`) with automatic unit conversion (`g`, `kg`, `ml`, `L`, `u`). |
| **Products** | Supports both multi-item **Recipes** (combining ingredients and packaging) and ready-made **Resale** items (pack price / pack quantity), with live unit cost, profit, and gross margin. |
| **Operating Costs & Break-Even** | Manages recurring monthly costs across 10 categories (including rent, electricity, water, internet, payroll, equipment, cleaning/consumables, marketing, taxes/licenses, and other) and computes deterministic monthly and daily break-even targets. |
| **Sales Reports** | Parses `.xlsx`, `.xls`, `.csv`, and `.tsv` exports client-side and accumulates up to 6 monthly snapshots as anonymous percentages and trends only (zero raw revenue totals or customer PII persisted). |
| **AI Financial Advisor** | Provides structured dish, menu, and local market-strategy analysis plus persistent monthly consultation threads backed by a live deterministic snapshot. |
| **Multi-Tenant & UX** | Per-business configurable exchange rate and monthly operating days, full EN/ES localization, light/dark themes, and a mobile-first accordion menu with responsive card views for tables. |

## Architecture & Security

| Layer | Implementation |
|-------|----------------|
| **Frontend** | React 19 + Vite 6 + Pure CSS (`src/index.css`) with zero UI framework overhead. Client-side spreadsheet parsing via SheetJS (`xlsx`). |
| **Database** | Supabase Postgres 17 with Row-Level Security (RLS) enabled on all `public` tables, strict `CHECK` constraints, and zero `anon` table grants. |
| **Authentication** | Supabase Auth supporting sign-in, invite-only closed pilot mode (`VITE_ALLOW_PUBLIC_SIGNUP=false` + Supabase signup toggle), optional self-signup, and `PASSWORD_RECOVERY` session gating. |
| **Edge Function** | `supabase/functions/gemini-advisor` (Deno) with `verify_jwt: true`, explicit `ALLOWED_ORIGINS` CORS allowlist, per-user rate limits (5/min, 30/day), SHA-256 response caching, and hexagonal AI provider adapters. |

## AI Provider Configuration (Supabase Secrets)

The Edge Function defaults to **Gemini Free Tier** (`gemini-3.5-flash-lite` with `store: false`), and can be switched to any supported provider via Supabase Edge Function Secrets without changing frontend code:

| Secret | Required | Description |
|--------|----------|-------------|
| `ALLOWED_ORIGINS` | Production | Comma-separated allowed frontend origins (e.g. `https://cos-calc-app.netlify.app`). |
| `AI_PROVIDER` | Optional | `gemini` (default), `openai`, `openai_compatible`, or `anthropic`. |
| `AI_API_KEY` | Yes (or `GEMINI_API_KEY`) | API key for the active provider. |
| `AI_MODEL` | Optional | Overrides the default model for the active provider. |
| `AI_BASE_URL` | Optional | Custom HTTPS base URL when using `openai_compatible`. |

## Project Structure

```text
.github/workflows/ci.yml              # GitHub Actions CI (Node 22: npm ci, npm test, npm run build)
netlify.toml                          # Netlify build config, SPA redirect, and HTTP security headers
src/
  components/                         # AuthForm, BusinessProfilePanel, CostSummary, DishForm, IngredientForm/List, AiAdvisorPanel
  hooks/                              # useAiAdvisor, useLocalStorage, useTheme
  i18n/                               # LanguageContext and full EN/ES translations
  lib/supabase.js                     # Supabase client initialization
  pages/                              # Dashboard, Ingredients, Dishes, Sales, Expenses, AiChat
  services/                           # cosCalcService (Postgres CRUD) and aiService (Edge Function calls)
  utils/                              # Deterministic math, break-even, sales parser/aggregator, auth validation, and node:test suites
supabase/functions/gemini-advisor/    # Deno Edge Function, server-side calculations, CORS, rate limiting, and AI adapters
```

## Deployment & CI Checklist

- [ ] **GitHub Actions CI:** `.github/workflows/ci.yml` runs `npm ci`, `npm test` (65 unit tests), and `npm run build` on every push and PR to `main`.
- [ ] **Netlify Hosting:** Connected to `main` using `netlify.toml`, with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` set as non-secret build variables.
- [ ] **Supabase CORS:** Production origin added to `ALLOWED_ORIGINS` in **Edge Functions -> Secrets** (no trailing slash).
- [ ] **Supabase Auth URLs:** Production URL set in **Authentication -> URL Configuration** (`Site URL` and `Redirect URLs`).
- [ ] **Closed Pilot Mode:** Disable **Allow new users to sign up** in **Authentication -> Sign In / Providers** and invite pilot users via **Authentication -> Users -> Invite user**.
