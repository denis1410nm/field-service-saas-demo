import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney, STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { everyLabel } from "@/lib/plans";
import { Avatar } from "@/components/avatar";
import { Time } from "@/components/time";
import { Card, Field, inputClass, primaryButton } from "@/components/ui";
import { addEquipment, removeEquipment } from "./actions";

const day = (d: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(`${d}T12:00:00`));

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");

  const { data: c } = await supabase.from("customers").select("id, name, phone, email, tags, locations(id, address)").eq("id", id).maybeSingle();
  if (!c) notFound();

  const [equipment, jobs, quotes, invoices, plans] = await Promise.all([
    supabase.from("equipment").select("id, kind, brand, model, serial, installed_on, warranty_until").eq("customer_id", id).order("created_at"),
    supabase.from("jobs").select("id, title, status, scheduled_at, equipment_id").eq("customer_id", id).order("scheduled_at", { ascending: false }),
    supabase.from("quotes").select("id, number, title, status, total_cents").eq("customer_id", id).order("created_at", { ascending: false }),
    supabase.from("invoices").select("id, status, total_cents, created_at").eq("customer_id", id).order("created_at", { ascending: false }),
    supabase.from("maintenance_plans").select("id, name, every_count, every_unit").eq("customer_id", id),
  ]);
  const paid = (invoices.data ?? []).filter((i) => i.status === "paid").reduce((s, i) => s + i.total_cents, 0);
  const today = new Date().toISOString().slice(0, 10);
  const locations = c.locations as { id: string; address: string }[];

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar id={c.id} name={c.name} />
        <div className="min-w-0 flex-1">
          <Link href="/customers" className="text-sm text-neutral-600 underline">← All customers</Link>
          <h1 className="text-2xl font-semibold">{c.name}</h1>
          <p className="text-sm text-neutral-600">{[c.phone, c.email].filter(Boolean).join(" · ")}</p>
          {locations.map((l) => (
            <p key={l.id} className="text-sm">{l.address}</p>
          ))}
        </div>
        <p className="text-sm text-neutral-600">
          Lifetime paid <span className="block text-xl font-semibold text-neutral-900">{formatMoney(paid)}</span>
        </p>
      </div>

      <Card>
        <h2 className="mb-3 font-medium">Equipment</h2>
        {(equipment.data ?? []).length === 0 && <p className="mb-3 text-sm text-neutral-600">Nothing recorded yet.</p>}
        <ul className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(equipment.data ?? []).map((e) => {
            const visits = (jobs.data ?? []).filter((j) => j.equipment_id === e.id).length;
            return (
              <li key={e.id} className="rounded-lg border border-neutral-200 p-3 text-sm">
                <p className="font-medium">{e.kind} · {[e.brand, e.model].filter(Boolean).join(" ")}</p>
                <p className="text-neutral-500">
                  {[e.serial && `Serial ${e.serial}`, e.installed_on && `installed ${day(e.installed_on)}`].filter(Boolean).join(" · ")}
                </p>
                {e.warranty_until && (
                  <p className={e.warranty_until < today ? "text-red-700" : "text-emerald-700"}>
                    {e.warranty_until < today ? "Warranty expired" : "Under warranty until"} {day(e.warranty_until)}
                  </p>
                )}
                <div className="mt-1 flex justify-between gap-2 text-neutral-500">
                  <span>{visits} {visits === 1 ? "visit" : "visits"}</span>
                  <form action={removeEquipment}>
                    <input type="hidden" name="equipmentId" value={e.id} />
                    <input type="hidden" name="customerId" value={c.id} />
                    <button className="text-xs text-red-600 underline">Remove</button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
        <details>
          <summary className="cursor-pointer text-sm font-medium">Add equipment</summary>
          <form action={addEquipment} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input type="hidden" name="customerId" value={c.id} />
            <input type="hidden" name="locationId" value={locations[0]?.id ?? ""} />
            <Field label="Type"><input name="kind" required placeholder="Furnace" className={inputClass} /></Field>
            <Field label="Brand"><input name="brand" className={inputClass} /></Field>
            <Field label="Model"><input name="model" className={inputClass} /></Field>
            <Field label="Serial number"><input name="serial" className={inputClass} /></Field>
            <Field label="Installed"><input name="installedOn" type="date" className={inputClass} /></Field>
            <Field label="Warranty until"><input name="warrantyUntil" type="date" className={inputClass} /></Field>
            <button className={`${primaryButton} justify-self-start`}>Save equipment</button>
          </form>
        </details>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-medium">Visit history</h2>
          <ul className="divide-y divide-neutral-200 text-sm">
            {(jobs.data ?? []).map((j) => (
              <li key={j.id}>
                <Link href={`/jobs/${j.id}`} className="flex items-center justify-between gap-3 py-2">
                  <span>{j.title}<span className="block text-neutral-500"><Time value={j.scheduled_at} /></span></span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs ${STATUS_STYLE[j.status]}`}>{STATUS_LABEL[j.status]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium">Quotes, invoices and plans</h2>
          <ul className="divide-y divide-neutral-200 text-sm">
            {(plans.data ?? []).map((p) => (
              <li key={p.id} className="py-2">{p.name} · {everyLabel(p.every_count, p.every_unit)}</li>
            ))}
            {(quotes.data ?? []).map((q) => (
              <li key={q.id}><Link href={`/quotes/${q.id}`} className="flex justify-between gap-3 py-2 underline">
                <span>Quote #{q.number} · {q.title}</span><span className="capitalize">{q.status.replace("_", " ")}</span>
              </Link></li>
            ))}
            {(invoices.data ?? []).map((i) => (
              <li key={i.id}><Link href={`/invoices/${i.id}`} className="flex justify-between gap-3 py-2 underline">
                <span>Invoice {formatMoney(i.total_cents)}</span><span className="capitalize">{i.status}</span>
              </Link></li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
