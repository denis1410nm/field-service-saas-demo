import { getPortalSession } from "@/lib/portal";
import { formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui";
import { RequestForm } from "./request-form";

type Row = {
  id: string;
  description: string;
  status: string;
  created_at: string;
  preferred_date: string | null;
  services: { name: string } | null;
};

const STATUS: Record<string, { label: string; style: string }> = {
  new: { label: "Received", style: "bg-blue-100 text-blue-800" },
  quoted: { label: "Quote prepared", style: "bg-violet-100 text-violet-800" },
  scheduled: { label: "Scheduled", style: "bg-emerald-100 text-emerald-800" },
  declined: { label: "Closed", style: "bg-neutral-100 text-neutral-700" },
};

export default async function RequestsPage() {
  const { supabase } = await getPortalSession();

  const [reqs, services, locations] = await Promise.all([
    supabase
      .from("service_requests")
      .select("id, description, status, created_at, preferred_date, services(name)")
      .order("created_at", { ascending: false }),
    supabase.from("services").select("id, name").eq("active", true).order("name"),
    supabase.from("locations").select("id, address"),
  ]);
  const requests = (reqs.data ?? []) as unknown as Row[];

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Requests</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">Ask for new work or a visit.</p>
      </div>

      <Card>
        <h2 className="mb-4 font-medium">New request</h2>
        <RequestForm
          services={(services.data ?? []).map((s) => ({ id: s.id as string, label: s.name as string }))}
          locations={(locations.data ?? []).map((l) => ({ id: l.id as string, label: l.address as string }))}
        />
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">Your requests</h2>
        {requests.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">No requests yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {requests.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="font-medium">{r.services?.name ?? "Service request"}</p>
                  <p className="text-sm">{r.description}</p>
                  <p className="text-xs text-neutral-500">{formatDateTime(r.created_at)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS[r.status].style}`}>
                  {STATUS[r.status].label}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
