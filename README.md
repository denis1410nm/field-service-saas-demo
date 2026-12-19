# Field Service Lite

A multi-tenant web app for small field-service businesses (HVAC, pool and hot tub, cleaning, maintenance). It replaces the spreadsheet-and-paper workflow with work orders, technician checklists, customer records, invoices and card payments.

**Live demo:** https://field-service-saas-demo.vercel.app (no sign-up; pick owner, technician or customer on the home page)

> **Status: concept project.** Built as a portfolio piece to show how I design and ship a secure multi-tenant SaaS. It is not a client engagement and has no production users. Stripe runs in test mode.

![Jobs list](docs/screenshots/jobs.jpg)

![Invoices](docs/screenshots/invoices.jpg)

## What it does

| Role | Can do |
| --- | --- |
| **Owner** | Everything below, plus invite and manage the team |
| **Dispatcher** | Customers, services, jobs, assignment, invoices |
| **Technician** | See only assigned jobs; record visit steps, tick the checklist, add notes and photos |
| **Customer** (portal) | See their own visits and invoices |

- **Schedule board:** day and week views, a row per technician with hours across, colour per person, a "to schedule" tray, drag a job to another technician or time (saved to the database with row level security, rolled back if rejected).
- **Home:** greeting, today's appointments with totals, workflow cards with counts and amounts (new, scheduled, in progress, to invoice, awaiting payment, paid), unpaid invoices.
- **Navigation:** icon sidebar on desktop, large-target bottom bar on phones, filter tabs with counts on the jobs list, avatars with a stable colour per person.
- **Jobs:** create from a customer address and service, assign to a technician, track status. A service carries a checklist that is copied onto each job.
- **Technician view:** step timeline (on my way, arrived, started, finished) with timestamps, checklist, notes, private photo upload.
- **Invoices:** created from a job, editable while a draft, status flow `draft → sent → paid` (or void), CSV export.
- **Card payments:** Stripe Checkout (test mode). The return route re-fetches the session from Stripe and checks invoice id, paid status and amount before marking anything paid.
- **Team and portal invites:** single-use links, 7-day expiry.

## Security model

Authorization lives in the database, not only in the UI. A bug in the app code cannot leak another company's data because Postgres refuses the query.

- **Row level security on every table.** Rows carry a `company_id`; policies compare it with the signed-in user's company.
- **Roles enforced in policies**, not in React: technicians only read jobs assigned to them; customers only read their own jobs and invoices; only the owner can invite staff.
- **Gate codes are separated from addresses.** A technician sees the address for an assigned job, but the access notes (`location_access`) only while the job is scheduled or in progress.
- **Invites:** 256-bit random token, only its SHA-256 hash is stored, single use, expiry enforced inside a `SECURITY DEFINER` function.
- **Privilege escalation blocked:** a user cannot change their own role or move rows to another company.
- **Payments:** prices are read from the database when the Checkout Session is created; the browser never supplies an amount. Adaptive pricing is off so the charged amount equals the invoice.
- **Private storage:** job photos sit in a private bucket and are shown through short-lived signed URLs; upload type and size are validated.
- **Small hardening items:** open-redirect guard on the login `next` parameter, CSV formula-injection guard on export, `search_path` pinned on every `SECURITY DEFINER` function.

## Stack

Next.js (App Router, Server Actions) · TypeScript · Tailwind CSS · Supabase (Postgres, Auth, Storage) · Stripe Checkout · Zod · Vitest.

## Run it locally

Requires Node 22+, a free [Supabase](https://supabase.com) project and a Stripe account in **test mode**.

```bash
npm install
cp .env.local.example .env.local   # then fill in the values
npm run dev
```

`.env.local`:

| Variable | Where to find it |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Same page, the **publishable** key. Never use the secret key in this app |
| `STRIPE_SECRET_KEY` | Stripe test mode → Developers → API keys (`sk_test_…`) |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` locally |

Apply the SQL in `supabase/migrations/` in order, using the Supabase SQL Editor:

1. `0001_init.sql` schema, policies, private photo bucket
2. `0002_fix_policy_recursion.sql` removes a policy cycle between customers and jobs
3. `0003_invites.sql` invites and customer portal access
4. `0004_location_access.sql` splits gate codes from addresses
5. `0005_demo.sql` demo accounts configuration and `reset_demo()` (optional, see below)

In Supabase → Authentication → Sign In / Providers → Email, turn **Confirm email** off for local development.

## Public demo (optional)

The home page can offer three buttons that sign a visitor in as a shared owner, technician or customer with realistic sample data (an HVAC company with jobs in every status, invoices paid, due and draft, checklists, notes).

1. Create three users in Supabase Auth (owner, technician, customer) and let the owner create the company.
2. Add `DEMO_OWNER_*`, `DEMO_TECH_*` and `DEMO_CUSTOMER_*` email and password variables on the server. They never reach the browser.
3. Run `0005_demo.sql`.

`reset_demo()` is a `SECURITY DEFINER` function that only works for the demo accounts. It wipes and re-seeds the demo company, throttled to once per 10 minutes on entry, with a "Reset sample data" button in the demo banner. Real companies cannot call it (covered by tests).

## Tests

```bash
npm test            # everything
npm run test:unit   # pure functions
npm run test:rls    # security tests against your Supabase project
npm run typecheck
npm run lint
```

- **Unit tests** cover the open-redirect guard, CSV escaping, money formatting and invite tokens.
- **RLS integration tests** (43) run against a real Supabase project. Each run signs up fresh users and checks, as each role, what they can and cannot read or write: signed-out visitors, company A versus company B, technician, dispatcher, portal customer, the gate-code lifecycle, and invite abuse (reuse, expiry, guessed tokens, joining a second company).

The RLS tests create users and companies in the project they run against and cannot delete them (that needs a server-side key). Run them against a development project, not production.

## Project layout

```
src/app/(app)/        staff and technician screens (jobs, customers, services, invoices, team)
src/app/portal/       customer portal
src/app/join/[token]/ invite acceptance
src/lib/session.ts    signed-in user, role and company; redirects when missing
src/lib/supabase/     browser, server and proxy clients (cookie sessions)
supabase/migrations/  schema and policies
tests/                unit and RLS tests
```

## Known limits and roadmap

- A customer cannot pay from the portal yet. That needs a Stripe webhook that updates invoices with a server-side service key, which this demo deliberately avoids. Today only staff start a card payment.
- The schedule treats every job as one hour (no duration field yet) and drag and drop works with a mouse, not touch.
- No offline mode for technicians in poor coverage. Planned: local outbox with idempotent replay.
- No email, SMS or WhatsApp notifications.
- No parts and stock tracking yet (tables exist, screens do not).
- Technician role can update any column on their own job rows; a column-level restriction (status and checklist only) is a sensible next hardening step.
