# SolveMarket

An outcome-first **Call for Bids (CFB)** marketplace monorepo built for **Cloudflare Workers + D1 + R2 + Pages**.

Procurers publish complete work packages (`>$1,000 USD`), Bidders submit live working demos or screenshots anonymously (`Bidder-XXXX`), and Procurers purchase the winning deliverable into escrow with 48-hour auto-confirmation, 5-day settlement clearance, 85% direct bidder rewards, and independent Tech Expert dispute arbitration.

---

## Monorepo Structure

```text
solve/
├── packages/
│   └── shared/          # @solve/shared — Domain constants, class/emoji tiers, Zod schemas, pure calculators
├── apps/
│   ├── api/             # @solve/api — Hono + Drizzle ORM + D1 + R2 + Cron Worker
│   └── web/             # @solve/web — React 18 + Vite + Tailwind CSS
├── .local/
│   ├── prd.md           # Product requirements
│   └── arch.md          # Architecture & sequence/state diagrams
└── package.json         # npm workspaces root
```

---

## Prerequisites

- **Node.js** `>= 20` and **npm** `>= 10`
- **Cloudflare account** + `wrangler` CLI (included in `@solve/api` devDependencies) for D1/R2/Workers deployment

---

## Local Development

### 1. Install Dependencies

```bash
npm install
```

### 2. Build Shared Package & Verify Tests

```bash
npm run build
npm run test
```

- `@solve/shared` runs Vitest unit tests (`packages/shared/src/domain.test.ts`).
- `@solve/api` runs full-stack integration tests against in-memory SQLite (`apps/api/tests/api.test.ts`).

### 3. Configure Local D1 Database & Env Vars

Create `apps/api/.dev.vars` (gitignored) if you want to test real external providers locally. **All keys are optional for local development**—if omitted, the API automatically uses `MockPaymentProvider`, `OutboxEmailService` (logs links/tokens to console), and `DatabaseStorageService`:

```ini
# Optional: Airwallex (demo or prod)
AIRWALLEX_CLIENT_ID=""
AIRWALLEX_API_KEY=""

# Optional: Resend email delivery
RESEND_API_KEY=""

# Optional: Cloudflare Turnstile bot protection
TURNSTILE_SECRET_KEY=""
```

Generate Drizzle SQL migrations and apply them to your local D1 database:

```bash
npm run db:generate --workspace=@solve/api
npx wrangler d1 migrations apply solve-db --local --config apps/api/wrangler.toml
```

### 4. Start API & Frontend Dev Servers

Open two terminals:

```bash
# Terminal 1: Cloudflare Worker API (http://127.0.0.1:8787)
npm run dev:api

# Terminal 2: React + Vite Web App (http://localhost:5173, proxies /api -> :8787)
npm run dev:web
```

---

## Useful Workspace Commands

| Command | Description |
| :--- | :--- |
| `npm run build` | Build `@solve/shared`, typecheck `@solve/api`, and build `@solve/web` (`dist/`) |
| `npm run typecheck` | Run TypeScript typechecks across all 3 workspaces |
| `npm run test` | Run Vitest suites in `@solve/shared` and `@solve/api` |
| `npm run dev:api` | Start Wrangler local dev server for `@solve/api` |
| `npm run dev:web` | Start Vite dev server for `@solve/web` |
| `npm run dev:web:mock` | Start `@solve/web` standalone with in-browser mock API & demo users (see `.local/mock.md`) |

---

## Deploying to Cloudflare

### 1. Provision D1 & R2

```bash
cd apps/api
npx wrangler d1 create solve-db
npx wrangler r2 bucket create solve-storage
```

Update `database_id` (and `APP_ORIGIN` / `EXPERT_EMAIL` / `AIRWALLEX_ENV`) in `apps/api/wrangler.toml`.

### 2. Apply Remote D1 Migrations & Set Secrets

```bash
cd apps/api
npx wrangler d1 migrations apply solve-db --remote
npx wrangler secret put AIRWALLEX_CLIENT_ID
npx wrangler secret put AIRWALLEX_API_KEY
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put TURNSTILE_SECRET_KEY
```

### 3. Deploy the API Worker

```bash
cd apps/api
npx wrangler deploy
```

This also registers the hourly Cron Trigger (`0 * * * *`) that auto-confirms deliverables after 48 hours.

### 4. Deploy the Frontend (`apps/web`) to Cloudflare Pages

1. Build `@solve/shared` and `@solve/web`:
   ```bash
   npm run build --workspace=@solve/shared
   npm run build --workspace=@solve/web
   ```
2. Deploy `apps/web/dist` via Cloudflare Pages (or `npx wrangler pages deploy apps/web/dist --project-name solve-web`).
3. Configure `/api/*`, `/sitemap.xml`, `/robots.txt`, and `/seo/*` to route to your `@solve/api` Worker (via Cloudflare Routes or Pages Functions proxy).
