"use client";

import { useHydrated } from "@/lib/use-hydrated";
import { colorFor } from "@/components/avatar";
import { Card, primaryButton } from "@/components/ui";
import { routeKm } from "@/lib/geo";
import { routeUrl } from "@/lib/maps";
import { optimizeRoute } from "./actions";
import { LiveMap } from "./live-map";

export type MapJob = {
  id: string;
  title: string;
  status: string;
  at: string;
  assignedTo: string | null;
  customer: string;
  address: string;
  lat: number | null;
  lng: number | null;
};
export type Person = { id: string; name: string; position: { lat: number; lng: number; updatedAt: string } | null };

/** "Today" depends on the dispatcher's time zone, so it is worked out in the browser. */
export function MapView({ jobs, people }: { jobs: MapJob[]; people: Person[] }) {
  const hydrated = useHydrated();
  if (!hydrated) return <div className="h-[26rem] animate-pulse rounded-xl bg-neutral-100" />;

  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const today = jobs
    .filter((j) => Date.parse(j.at) >= from.getTime() && Date.parse(j.at) < to.getTime())
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  const groups = [...people, { id: "", name: "Unassigned", position: null } as Person]
    .map((p) => ({ ...p, stops: today.filter((j) => (j.assignedTo ?? "") === p.id) }))
    .filter((g) => g.stops.length > 0 || g.position);

  const stops = groups.flatMap((g) =>
    g.stops.flatMap((j, i) =>
      j.lat != null && j.lng != null
        ? [{ id: j.id, lat: j.lat, lng: j.lng, order: i + 1, color: colorFor(g.id || null).hex, title: j.customer, detail: `${time(j.at)} · ${j.title}` }]
        : [],
    ),
  );
  const workers = groups.flatMap((g) =>
    g.position
      ? [{ id: g.id, lat: g.position.lat, lng: g.position.lng, color: colorFor(g.id).hex, name: g.name, seen: `Seen ${time(g.position.updatedAt)}` }]
      : [],
  );

  return (
    <>
      <LiveMap stops={stops} workers={workers} />
      {groups.length === 0 && <p className="text-sm text-neutral-600">No visits today and nobody is sharing a location.</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {groups.map((g) => {
          const located = g.stops.flatMap((j) => (j.lat != null && j.lng != null ? [{ lat: j.lat, lng: j.lng }] : []));
          const link = routeUrl(g.stops.map((j) => j.address));
          return (
            <Card key={g.id || "none"}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: colorFor(g.id || null).hex }} aria-hidden />
                <h2 className="font-medium">{g.name}</h2>
                <span className="text-xs text-neutral-500">
                  {g.stops.length} {g.stops.length === 1 ? "stop" : "stops"}
                  {located.length > 0 && ` · about ${routeKm(g.position ?? located[0], located).toFixed(1)} km`}
                  {g.position && ` · seen ${time(g.position.updatedAt)}`}
                </span>
              </div>
              <ol className="list-decimal pl-5 text-sm">
                {g.stops.map((j) => (
                  <li key={j.id} className="py-0.5">
                    {time(j.at)} · {j.customer} <span className="text-neutral-500">· {j.address}</span>
                  </li>
                ))}
              </ol>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {g.id && g.stops.filter((j) => j.status === "scheduled").length > 1 && (
                  <form action={optimizeRoute}>
                    <input type="hidden" name="technicianId" value={g.id} />
                    <input type="hidden" name="from" value={from.toISOString()} />
                    <input type="hidden" name="to" value={to.toISOString()} />
                    <button className={primaryButton}>Optimize order and times</button>
                  </form>
                )}
                {link && (
                  <a href={link} target="_blank" rel="noreferrer" className="text-sm underline">
                    Open directions
                  </a>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
