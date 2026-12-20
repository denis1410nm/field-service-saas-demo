import { after } from "next/server";
import { runAutomations } from "@/lib/outbox";
import Link from "next/link";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui";
import { GreetingAndToday, type TodayJob } from "./today";

type JobRow = {
  id: string;
  title: string;
  status: string;
  scheduled_at: string | null;
  assigned_to: string | null;
  customers: { name: string } | null;
  assignee: { full_name: string | null } | null;
};
type InvoiceRow = {
  id: string;
  job_id: string | null;
  status: string;
  total_cents: number;
  customers: { name: string } | null;
};

export default async function DashboardPage() {
  const { supabase, role, fullName } = await getSession();
  // Reminders, plan visits and queued messages, without delaying the page.
  if (isStaff(role)) after(() => runAutomations(supabase));
  const staff = isStaff(role);

  // RLS already limits rows to this company (and, for technicians, to their jobs).
  const [jobsRes, invoicesRes] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, title, status, scheduled_at, assigned_to, customers(name), assignee:profiles!jobs_assigned_to_fkey(full_name)",
      ),
    staff
      ? supabase
          .from("invoices")
          .select("id, job_id, status, total_cents, customers(name)")
      : Promise.resolve({ data: [] as InvoiceRow[] }),
  ]);
  const jobs = (jobsRes.data ?? []) as unknown as JobRow[];
  const invoices = (invoicesRes.data ?? []) as unknown as InvoiceRow[];

  const count = (s: string) => jobs.filter((j) => j.status === s).length;
  const invoicedJobIds = new Set(invoices.map((i) => i.job_id).filter(Boolean));
  const toInvoice = jobs.filter(
    (j) => j.status === "completed" && !invoicedJobIds.has(j.id),
  ).length;
  const sum = (status: string) =>
    invoices
      .filter((i) => i.status === status)
      .reduce((s, i) => s + i.total_cents, 0);
  const sentInvoices = invoices.filter((i) => i.status === "sent");

  const pipeline = [
    { label: "New", value: String(count("new")), bar: "bg-neutral-400", href: "/jobs?status=new" },
    { label: "Scheduled", value: String(count("scheduled")), bar: "bg-blue-500", href: "/jobs?status=scheduled" },
    { label: "In progress", value: String(count("in_progress")), bar: "bg-amber-500", href: "/jobs?status=in_progress" },
    ...(staff
      ? [
          { label: "To invoice", value: String(toInvoice), bar: "bg-violet-500", href: "/jobs?status=completed" },
          { label: "Awaiting payment", value: formatMoney(sum("sent")), bar: "bg-rose-500", href: "/invoices" },
          { label: "Paid", value: formatMoney(sum("paid")), bar: "bg-brand-soft0", href: "/invoices" },
        ]
      : [{ label: "Completed", value: String(count("completed")), bar: "bg-brand-soft0", href: "/jobs?status=completed" }]),
  ];

  const todayJobs: TodayJob[] = jobs.map((j) => ({
    id: j.id,
    title: j.title,
    status: j.status,
    scheduledAt: j.scheduled_at,
    customer: j.customers?.name ?? "",
    assigneeId: j.assigned_to,
    assigneeName: j.assignee?.full_name ?? null,
  }));

  return (
    <>
      <GreetingAndToday
        firstName={fullName.split(" ")[0] ?? ""}
        jobs={todayJobs}
      />

      <section
        aria-label="Workflow"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
      >
        {pipeline.map((p) => (
          <Link
            key={p.label}
            href={p.href}
            className="overflow-hidden rounded-xl border border-neutral-200 bg-white transition hover:shadow-md dark:border-neutral-800 dark:bg-neutral-950"
          >
            <div className={`h-1.5 ${p.bar}`} />
            <div className="p-4">
              <p className="text-xs uppercase tracking-wide text-neutral-500">
                {p.label}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {p.value}
              </p>
            </div>
          </Link>
        ))}
      </section>

      {staff && (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">Waiting for payment</h2>
            <Link href="/invoices" className="text-sm underline">
              All invoices
            </Link>
          </div>
          {sentInvoices.length === 0 ? (
            <p className="py-4 text-center text-sm text-neutral-500">
              Nothing outstanding.
            </p>
          ) : (
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {sentInvoices.map((i) => (
                <li key={i.id}>
                  <Link
                    href={`/invoices/${i.id}`}
                    className="flex items-center justify-between py-3 hover:opacity-80"
                  >
                    <span>{i.customers?.name}</span>
                    <span className="font-medium tabular-nums">
                      {formatMoney(i.total_cents)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
