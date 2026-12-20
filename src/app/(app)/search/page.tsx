import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney, STATUS_LABEL } from "@/lib/format";
import { likeTerm } from "@/lib/search";
import { Card, inputClass, primaryButton } from "@/components/ui";

type Hit = { href: string; title: string; detail: string };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");
  const term = likeTerm(q);

  const groups: { title: string; hits: Hit[] }[] = [];
  if (term) {
    const [customers, addresses, jobs, quotes, equipment] = await Promise.all([
      supabase.from("customers").select("id, name, phone, email").or(`name.ilike.${term},email.ilike.${term},phone.ilike.${term}`).limit(10),
      supabase.from("locations").select("id, address, customer_id, customers(name)").ilike("address", term).limit(10),
      supabase.from("jobs").select("id, title, status, customers(name)").or(`title.ilike.${term},description.ilike.${term}`).limit(10),
      supabase.from("quotes").select("id, number, title, total_cents").ilike("title", term).limit(10),
      supabase.from("equipment").select("id, customer_id, kind, brand, model, serial").or(`serial.ilike.${term},model.ilike.${term},brand.ilike.${term},kind.ilike.${term}`).limit(10),
    ]);
    const name = (row: unknown) => (row as { name: string } | null)?.name ?? "";
    groups.push(
      {
        title: "Customers",
        hits: [
          ...(customers.data ?? []).map((c) => ({ href: `/customers/${c.id}`, title: c.name, detail: [c.phone, c.email].filter(Boolean).join(" · ") })),
          ...(addresses.data ?? []).map((l) => ({ href: `/customers/${l.customer_id}`, title: name(l.customers), detail: l.address })),
        ],
      },
      { title: "Jobs", hits: (jobs.data ?? []).map((j) => ({ href: `/jobs/${j.id}`, title: j.title, detail: `${name(j.customers)} · ${STATUS_LABEL[j.status]}` })) },
      { title: "Quotes", hits: (quotes.data ?? []).map((x) => ({ href: `/quotes/${x.id}`, title: `#${x.number} · ${x.title}`, detail: formatMoney(x.total_cents) })) },
      {
        title: "Equipment",
        hits: (equipment.data ?? []).map((e) => ({
          href: `/customers/${e.customer_id}`,
          title: [e.brand, e.model].filter(Boolean).join(" ") || e.kind,
          detail: [e.kind, e.serial && `serial ${e.serial}`].filter(Boolean).join(" · "),
        })),
      },
    );
  }
  const found = groups.filter((g) => g.hits.length > 0);

  return (
    <>
      <h1 className="text-2xl font-semibold">Search</h1>
      <form className="flex gap-2">
        <input name="q" defaultValue={q} autoFocus placeholder="Name, address, phone, job, serial number" aria-label="Search" className={`${inputClass} min-h-11 flex-1`} />
        <button className={primaryButton}>Search</button>
      </form>
      {q && !term && <p className="text-sm text-neutral-600">Type at least two characters.</p>}
      {term && found.length === 0 && <p className="text-sm text-neutral-600">Nothing found.</p>}
      {found.map((g) => (
        <Card key={g.title}>
          <h2 className="mb-2 font-medium">{g.title}</h2>
          <ul className="divide-y divide-neutral-200 text-sm">
            {g.hits.map((h, i) => (
              <li key={`${h.href}-${i}`}>
                <Link href={h.href} className="block py-2 hover:bg-neutral-50">
                  <span className="font-medium">{h.title}</span>
                  <span className="block text-neutral-500">{h.detail}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}
