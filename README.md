# Field Service Lite

A multi-tenant web app for small field-service businesses (HVAC, pool and hot tub, cleaning, maintenance). It replaces the spreadsheet-and-paper workflow with work orders, technician checklists, customer records, invoices and card payments.

**Live demo:** https://field-service-saas-demo.vercel.app (no sign-up; pick owner, technician or customer on the home page)

> **Status: concept project.** Built as a portfolio piece to show how I design and ship a secure multi-tenant SaaS. It is not a client engagement and has no production users. Stripe runs in test mode.

![Jobs list](docs/screenshots/jobs.jpg)

![Invoices](docs/screenshots/invoices.jpg)

## What it does

| Role | Can do |
| --- | --- |
| **Owner** | Everything below, plus reports, the team, labor costs, message settings, online booking and branding |
| **Dispatcher** | Schedule, live map, requests, quotes, customers, services, jobs, maintenance plans, price book, invoices, messages |
| **Technician** | See only assigned jobs; record visit steps, tick the checklist, add notes and photos |
| **Customer** (portal) | Appointments, requests, quotes to approve and sign, invoices to pay, contact |

- **Schedule board:** day, week and month views, a row per technician with hours across, colour per person, job lengths, status filters with counts, a "to schedule" tray. Drag a job to another technician or time, or tap it to edit technician, time and length (works on a phone). A **Route** mode lists each technician's stops in order with a Google Maps route link. Moves are saved with row level security and rolled back if rejected.
- **Home:** greeting, today's appointments with totals, workflow cards with counts and amounts, unpaid invoices.
- **Navigation:** icon sidebar on desktop, large-target bottom bar on phones, avatars with a stable colour per person.
- **Jobs:** create from a customer address and service, assign, set a length, track status. A service carries a checklist that is copied onto each job.
- **Job page:** progress bar, the dispatcher's note for the technician highlighted, one big next-step button, checklist with progress, photos, parts, an activity timeline, customer tags, tap-to-call/text/email and a Navigate button.
- **Quotes:** line items with optional extras, tax, validity date. The customer opens it in the portal, ticks the extras they want (total updates live), types their name to sign, and approves, asks for changes or declines. An approved quote becomes a job and a draft invoice with exactly what was accepted.
- **Requests:** customers ask for work in the portal; staff turn a request into a quote or a job.
- **Branding:** the owner sets a logo and a colour; the whole app, quotes and the customer portal use it.
- **Invoices:** created from a job or a quote, editable while a draft, status flow `draft → sent → paid` (or void), CSV export.
- **Card payments:** Stripe Checkout (test mode), by staff or by the customer from the portal. The return route re-fetches the session from Stripe and checks invoice id, currency, paid status and amount before marking anything paid.
- **Team and portal invites:** single-use links, 7-day expiry.
- **Password reset** by email. For this, add `<your app URL>/auth/confirm**` to the Supabase redirect URLs and connect your own SMTP server; the built-in Supabase mailer is heavily limited.
- **Good / Better / Best quotes:** the customer compares packages and picks one before signing.
- **Customer history and equipment:** each customer has a page with their units (serial, warranty), visits, quotes, invoices and plans; global search finds any of them.
- **Proof of work:** before and after photos, a finger signature, and a service report the customer opens in the portal.
- **Custom job forms:** readings and checks per service; required fields must be filled before a job can be finished.
- **Working hours and time off** shown on the schedule.
- **CSV import** of customers, with duplicate emails skipped.
- **AI quote drafts (optional):** Claude suggests line items from a description and photo using your price list; a person reviews them. Limited to 20 a day per company, off without an API key, and the public demo shows a fixed sample.
- **Maintenance plans:** repeat visits every N weeks or months; visits are booked ahead automatically, each one exactly once.
- **Messages:** booking, day-before reminder, "on the way", quote, invoice, overdue, receipt and review request. Email goes through Resend and texts through Twilio when their keys are set; without keys (and always in the demo) they are shown as simulated.
- **Online booking:** a public page per company (`/book/your-company`) that creates a request. Rate limited, with a bot trap.
- **Live map:** today's visits in driving order (Leaflet and OpenStreetMap), technicians who choose to share their location, and one-click reordering of a route by nearest stop.
- **Offline for technicians:** unfinished jobs are saved on the phone; steps, checklist ticks and notes made without signal are sent later with their real times. Signing out wipes the saved copies.
- **Price book and stock:** prices and costs, parts added to jobs, stock counted down, low-stock warning.
- **Payments:** deposits from a quote, partial payments by cash, check or bank, card payments of what is due, and CSV export for QuickBooks or Xero.
- **Reports:** money per month, outstanding and overdue, quote win rate, revenue by service, and hours, labor, parts and profit per technician.

## Security model

Authorization lives in the database, not only in the UI. A bug in the app code cannot leak another company's data because Postgres refuses the query.

- **Row level security on every table.** Rows carry a `company_id`; policies compare it with the signed-in user's company.
- **Roles enforced in policies**, not in React: technicians only read jobs assigned to them; customers only read their own jobs and invoices; only the owner can invite staff.
- **Gate codes are separated from addresses.** A technician sees the address for an assigned job, but the access notes (`location_access`) only while the job is scheduled or in progress.
- **Invites:** 256-bit random token, only its SHA-256 hash is stored, single use, expiry enforced inside a `SECURITY DEFINER` function.
- **Privilege escalation blocked:** a user cannot change their own role or move rows to another company.
- **New operations rules live in the database:** job parts take their price from the price book, messages are queued by triggers and cannot be written through the API, a payment cannot exceed the balance, and the public booking function never attaches to an existing customer.
- **Payments:** prices are read from the database when the Checkout Session is created; the browser never supplies an amount. Adaptive pricing is off so the charged amount equals the invoice.
- **A customer cannot mark their own invoice paid.** Customers have no write access to invoices. After the server verifies the Stripe session it calls a database function with a secret only the server knows (only its SHA-256 hash is stored); the function also checks the invoice belongs to the caller.
- **Quote approval is a database function, not a table write.** Totals are recomputed there from the extras the customer chose; drafts are invisible to customers; a quote can be answered once.
- **Branding is safe by construction:** the colour is validated as a hex code in the database and in code, logos accept only PNG/JPG/WebP up to 1 MB, and only the owner can write into their company's folder.
- **Private storage:** job photos sit in a private bucket and are shown through short-lived signed URLs; upload type and size are validated.
- **Small hardening items:** open-redirect guard on the login `next` parameter, CSV formula-injection guard on export, `search_path` pinned on every `SECURITY DEFINER` function.

## Stack

Next.js (App Router, Server Actions) · TypeScript · Tailwind CSS · Supabase (Postgres, Auth, Storage) · Stripe Checkout · Leaflet · Zod · Vitest.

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
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional: real email |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Optional: real text messages |
| `ANTHROPIC_API_KEY` | Optional: AI quote drafts (paid per use) |
| `INVOICE_PAID_SECRET` | A long random string you generate. Its SHA-256 goes into the `app_secrets` table (see migration 0006); the plain value stays on the server |

Apply the SQL in `supabase/migrations/` in order, using the Supabase SQL Editor:

1. `0001_init.sql` schema, policies, private photo bucket
2. `0002_fix_policy_recursion.sql` removes a policy cycle between customers and jobs
3. `0003_invites.sql` invites and customer portal access
4. `0004_location_access.sql` splits gate codes from addresses
5. `0005_demo.sql` demo accounts configuration and `reset_demo()` (optional, see below)
6. `0006_quotes_portal_branding.sql` job lengths, customer tags, branding and logo storage, requests, quotes, secret-gated payment confirmation. The file inserts the SHA-256 of the author's own `INVOICE_PAID_SECRET` (a hash, not the secret). For your own project generate a long random value, put it in `.env.local`, and replace the hash with its SHA-256
7. `0007_demo_seed_v2.sql` richer demo data and portal access to the service list (optional)
8. `0008_operations.sql` plans, messages, online booking, payments, map positions
9. `0009_demo_seed_v3.sql` demo data for them (needs 0007)
10. `0010_field_work.sql` quote packages, equipment, signatures, forms, hours
11. `0011_demo_seed_v4.sql` demo data for them (needs 0009)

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

- **Unit tests** cover the open-redirect guard, CSV escaping, money formatting, invite tokens, quote totals and tax rounding, tag parsing, maps links and brand colour handling.
- **RLS integration tests** (about 95) run against a real Supabase project. Each run signs up fresh users and checks, as each role, what they can and cannot read or write: signed-out visitors, company A versus company B, technician, dispatcher, portal customer, the gate-code lifecycle, invite abuse (reuse, expiry, guessed tokens, joining a second company), quote approval rules, request spoofing, branding and logo permissions, and the payment confirmation secret.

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

- No Stripe webhook: a card payment is recorded when the customer returns from Stripe.
- No background scheduler: reminders, plan visits and message delivery run when staff open the home page (or press the button on Messages).
- Email and SMS adapters are written but have not been run against live provider accounts.
- AI drafting has not been run against the live API.
- Time off is shown on the schedule but does not block a booking.
- Accounting is a file export, not a live QuickBooks or Xero sync. The Xero file uses account 200 and no tax codes; adjust on import.
- Route ordering is nearest-stop with straight-line distances, not real traffic. Addresses are located with OpenStreetMap Nominatim, which receives the address.
- Offline covers technician steps, checklist and notes. Photos and parts need a connection.
- Drag and drop on the schedule needs a mouse; on touch devices a tap opens an edit dialog.
- The technician role can update any column on its own job rows; a column-level restriction is a sensible next hardening step.
