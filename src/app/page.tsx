import Link from "next/link";
import { demoEnabled } from "@/lib/demo";
import { signInAsDemo } from "@/app/demo/actions";

const DEMOS = [
  { role: "owner", title: "Owner", text: "Jobs, customers, invoices, team" },
  { role: "technician", title: "Technician", text: "Assigned jobs, checklist, photos" },
  { role: "customer", title: "Customer", text: "Visits and invoices portal" },
] as const;

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div className="flex flex-col gap-4">
        <p className="text-sm font-medium uppercase tracking-wide text-brand">
          Field Service Lite
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          Work orders, technicians and invoices in one place.
        </h1>
        <p className="max-w-xl text-lg text-neutral-600 dark:text-neutral-400">
          Built for small HVAC, pool, cleaning and maintenance businesses that
          still run on spreadsheets and paper.
        </p>
      </div>

      {demoEnabled() && (
        <section aria-labelledby="demo-heading" className="flex flex-col gap-3">
          <h2 id="demo-heading" className="font-medium">
            Try the demo. No sign-up.
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {DEMOS.map((d) => (
              <form
                key={d.role}
                action={signInAsDemo}
                className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800"
              >
                <input type="hidden" name="role" value={d.role} />
                <p className="font-medium">{d.title}</p>
                <p className="mb-3 text-sm text-neutral-600 dark:text-neutral-400">
                  {d.text}
                </p>
                <button className="w-full rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand-dark">
                  Enter as {d.title.toLowerCase()}
                </button>
              </form>
            ))}
          </div>
          <p className="text-sm">
            <Link href="/book/cool-breeze" className="underline">
              Try the online booking page customers see
            </Link>
          </p>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Sample data and Stripe test mode. Nothing is real.
          </p>
        </section>
      )}

      <div className="flex gap-3">
        <Link
          href="/login"
          className="rounded-lg border border-neutral-300 px-5 py-2.5 font-medium hover:bg-neutral-50 dark:hover:bg-neutral-900"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
