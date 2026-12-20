import { getSession, isStaff } from "@/lib/session";
import { DemoBanner } from "@/components/demo-banner";
import { OfflineSync } from "@/components/offline-sync";
import { Avatar } from "@/components/avatar";
import { BottomNav, SidebarNav, type NavKey } from "@/components/nav";
import { brandStyle } from "@/lib/brand";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { companyName, fullName, role, userId, brandColor, logoUrl } =
    await getSession();

  const keys: NavKey[] = isStaff(role)
    ? [
        "dashboard",
        "search",
        "schedule",
        "map",
        "requests",
        "quotes",
        "jobs",
        "plans",
        "customers",
        "services",
        "forms",
        "inventory",
        "invoices",
        "messages",
        ...(role === "owner" ? (["reports", "team", "settings"] as NavKey[]) : []),
      ]
    : ["jobs", "dashboard"];

  return (
    <div className="flex min-h-screen flex-col" style={brandStyle(brandColor)}>
      <DemoBanner returnTo={role === "technician" ? "/jobs" : "/dashboard"} />
      <div className="flex flex-1">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between gap-3 bg-slate-900 p-4 lg:flex">
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
            <div className="px-3 pt-2">
              {logoUrl ? (
                // Company logos are user-uploaded files from public storage.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt={companyName}
                  className="mb-2 max-h-12 w-auto max-w-full rounded bg-white/95 object-contain p-1"
                />
              ) : (
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Field Service
                </p>
              )}
              <p className="truncate text-lg font-semibold text-white">
                {companyName}
              </p>
            </div>
            <SidebarNav keys={keys} />
          </div>
          <div className="flex items-center gap-3 rounded-lg bg-white/5 p-3">
            <Avatar id={userId} name={fullName} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">
                {fullName}
              </p>
              <p className="text-xs capitalize text-slate-400">{role}</p>
            </div>
            <form action="/auth/signout" method="post">
              <button className="rounded-md px-2 py-1 text-xs text-slate-300 hover:bg-white/10 hover:text-white">
                Sign out
              </button>
            </form>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 lg:hidden dark:border-neutral-800">
            <p className="truncate font-semibold">{companyName}</p>
            <form action="/auth/signout" method="post">
              <button className="rounded-lg border border-neutral-300 px-3 py-2 text-sm">
                Sign out
              </button>
            </form>
          </header>
          <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
            {role === "technician" && <OfflineSync />}
            {children}
          </main>
        </div>
      </div>
      <BottomNav keys={keys} />
    </div>
  );
}
