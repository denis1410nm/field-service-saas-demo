import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-wide text-emerald-700">
        Field Service Lite
      </p>
      <h1 className="text-4xl font-semibold tracking-tight">
        Work orders, technicians and invoices in one place.
      </h1>
      <p className="max-w-xl text-lg text-neutral-600 dark:text-neutral-400">
        Built for small HVAC, pool, cleaning and maintenance businesses that
        still run on spreadsheets and paper.
      </p>
      <div className="flex gap-3">
        <Link
          href="/login"
          className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
