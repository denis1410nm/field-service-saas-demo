import { getPortalSession } from "@/lib/portal";
import { brandStyle } from "@/lib/brand";
import { DemoBanner } from "@/components/demo-banner";
import { PortalNav } from "@/components/portal-nav";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { supabase, company, customer } = await getPortalSession();

  const [quotes, invoices] = await Promise.all([
    supabase.from("quotes").select("id", { count: "exact", head: true }).eq("status", "sent"),
    supabase.from("invoices").select("id", { count: "exact", head: true }).eq("status", "sent"),
  ]);
  const badges = { quotes: quotes.count ?? 0, invoices: invoices.count ?? 0 };

  return (
    <div className="flex min-h-screen flex-col" style={brandStyle(company.brandColor)}>
      <DemoBanner returnTo="/portal" />
      <header className="border-b border-neutral-200 dark:border-neutral-800">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            {company.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={company.logoUrl} alt="" className="max-h-9 w-auto object-contain" />
            )}
            <p className="truncate font-semibold">{company.name}</p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-neutral-600 sm:inline dark:text-neutral-400">{customer.name}</span>
            <form action="/auth/signout" method="post">
              <button className="rounded-lg border border-neutral-300 px-3 py-2">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-5xl flex-1 gap-8 px-4 py-6 pb-24 md:pb-8">
        <aside className="hidden w-52 shrink-0 md:block">
          <PortalNav variant="side" badges={badges} />
        </aside>
        <main className="flex min-w-0 flex-1 flex-col gap-6">{children}</main>
      </div>
      <PortalNav variant="bottom" badges={badges} />
    </div>
  );
}
