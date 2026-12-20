import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { locateAddresses } from "./actions";
import { MapView, type MapJob, type Person } from "./map-view";

export default async function MapPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");

  const day = 86_400_000;
  const now = new Date().getTime();
  const [jobsRes, peopleRes, positionsRes, missingRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("id, title, status, scheduled_at, assigned_to, customers(name), locations(address, lat, lng)")
      .neq("status", "cancelled")
      .gte("scheduled_at", new Date(now - 2 * day).toISOString())
      .lt("scheduled_at", new Date(now + 2 * day).toISOString()),
    supabase.from("profiles").select("id, full_name"),
    supabase.from("tech_positions").select("profile_id, lat, lng, updated_at"),
    supabase.from("locations").select("id", { count: "exact", head: true }).is("lat", null),
  ]);

  const jobs: MapJob[] = (jobsRes.data ?? []).map((j) => {
    const c = j.customers as unknown as { name: string } | null;
    const l = j.locations as unknown as { address: string; lat: number | null; lng: number | null } | null;
    return {
      id: j.id as string,
      title: j.title as string,
      status: j.status as string,
      at: j.scheduled_at as string,
      assignedTo: j.assigned_to as string | null,
      customer: c?.name ?? "",
      address: l?.address ?? "",
      lat: l?.lat ?? null,
      lng: l?.lng ?? null,
    };
  });
  const positions = new Map((positionsRes.data ?? []).map((p) => [p.profile_id as string, p]));
  const people: Person[] = (peopleRes.data ?? []).map((p) => {
    const at = positions.get(p.id as string);
    return {
      id: p.id as string,
      name: (p.full_name as string) ?? "Unnamed",
      position: at ? { lat: at.lat, lng: at.lng, updatedAt: at.updated_at } : null,
    };
  });
  const missing = missingRes.count ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Map</h1>
          <p className="text-sm text-neutral-600">Today&apos;s visits and where your team is.</p>
        </div>
        {missing > 0 && (
          <form action={locateAddresses}>
            <button className="rounded-lg border border-neutral-300 px-4 py-2 text-sm">
              Locate {missing} new {missing === 1 ? "address" : "addresses"}
            </button>
          </form>
        )}
      </div>
      <MapView jobs={jobs} people={people} />
    </>
  );
}
