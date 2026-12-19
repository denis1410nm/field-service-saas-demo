import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatMoney, STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { Card } from "@/components/ui";
import { DemoBanner } from "@/components/demo-banner";

type PortalJob = {
  id: string;
  title: string;
  status: string;
  scheduled_at: string | null;
  locations: { address: string } | null;
};
type PortalInvoice = {
  id: string;
  status: string;
  total_cents: number;
  created_at: string;
};

const INVOICE_STYLE: Record<string, string> = {
  draft: "bg-neutral-100 text-neutral-700",
  sent: "bg-blue-100 text-blue-800",
  paid: "bg-emerald-100 text-emerald-800",
  void: "bg-red-100 text-red-800",
};

export default async function PortalPage() {
  const supabase = await createClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");

  // Company staff use the main app, not the portal.
  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (profile) redirect("/dashboard");

  const { data: customers } = await supabase.from("customers").select("name");
  if (!customers?.length) redirect("/onboarding");

  const [jobsRes, invoicesRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("id, title, status, scheduled_at, locations(address)")
      .order("scheduled_at", { ascending: false }),
    supabase
      .from("invoices")
      .select("id, status, total_cents, created_at")
      .neq("status", "draft")
      .order("created_at", { ascending: false }),
  ]);
  const jobs = (jobsRes.data ?? []) as unknown as PortalJob[];
  const invoices = (invoicesRes.data ?? []) as PortalInvoice[];

  return (
    <>
      <DemoBanner returnTo="/portal" />
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Hello, {customers[0].name}</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Your service visits and invoices
          </p>
        </div>
        <form action="/auth/signout" method="post">
          <button className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm">
            Sign out
          </button>
        </form>
      </header>

      <Card>
        <h2 className="mb-3 font-medium">Service visits</h2>
        {jobs.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            No visits yet.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {jobs.map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium">{j.title}</p>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    {formatDateTime(j.scheduled_at)}
                    {j.locations?.address ? ` · ${j.locations.address}` : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[j.status]}`}
                >
                  {STATUS_LABEL[j.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">Invoices</h2>
        {invoices.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            No invoices yet.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {invoices.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-4 py-3">
                <span className="text-sm text-neutral-600 dark:text-neutral-400">
                  {formatDateTime(i.created_at)}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-medium">{formatMoney(i.total_cents)}</span>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${INVOICE_STYLE[i.status]}`}
                  >
                    {i.status === "sent" ? "due" : i.status}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
    </>
  );
}
