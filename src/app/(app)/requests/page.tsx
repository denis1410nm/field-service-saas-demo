import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatDateTime } from "@/lib/format";
import { Avatar } from "@/components/avatar";
import { Card, primaryButton } from "@/components/ui";
import { createJobFromRequest, declineRequest } from "./actions";

type Row = {
  id: string;
  description: string;
  status: string;
  preferred_date: string | null;
  preferred_window: string;
  created_at: string;
  customer_id: string;
  customers: { name: string } | null;
  services: { name: string } | null;
};

const STATUS: Record<string, { label: string; style: string }> = {
  new: { label: "New", style: "bg-blue-100 text-blue-800" },
  quoted: { label: "Quoted", style: "bg-violet-100 text-violet-800" },
  scheduled: { label: "Scheduled", style: "bg-emerald-100 text-emerald-800" },
  declined: { label: "Declined", style: "bg-neutral-100 text-neutral-700" },
};

export default async function RequestsPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("service_requests")
    .select(
      "id, description, status, preferred_date, preferred_window, created_at, customer_id, customers(name), services(name)",
    )
    .order("created_at", { ascending: false });
  const requests = (data ?? []) as unknown as Row[];

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Requests</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Work your customers asked for in the portal.
        </p>
      </div>

      {requests.length === 0 ? (
        <Card>
          <p className="text-neutral-600 dark:text-neutral-400">No requests yet.</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {requests.map((r) => (
            <Card key={r.id}>
              <div className="flex items-start gap-4">
                <Avatar id={r.customer_id} name={r.customers?.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{r.customers?.name}</p>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS[r.status].style}`}>
                      {STATUS[r.status].label}
                    </span>
                    <span className="text-xs text-neutral-500">{formatDateTime(r.created_at)}</span>
                  </div>
                  <p className="text-sm font-medium">{r.services?.name ?? "Service not chosen"}</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{r.description}</p>
                  <p className="mt-1 text-xs text-neutral-500">
                    Preferred:{" "}
                    {r.preferred_date
                      ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(
                          new Date(`${r.preferred_date}T12:00:00`),
                        )
                      : "any day"}
                    , {r.preferred_window === "any" ? "any time" : r.preferred_window}
                  </p>
                  {r.status === "new" && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href={`/quotes/new?requestId=${r.id}`} className={primaryButton}>
                        Create quote
                      </Link>
                      <form action={createJobFromRequest}>
                        <input type="hidden" name="requestId" value={r.id} />
                        <button className="rounded-lg border border-neutral-300 px-4 py-2 text-sm">
                          Create job
                        </button>
                      </form>
                      <form action={declineRequest}>
                        <input type="hidden" name="requestId" value={r.id} />
                        <button className="px-3 py-2 text-sm text-neutral-600 underline">Decline</button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
