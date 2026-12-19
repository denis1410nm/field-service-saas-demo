import Link from "next/link";
import { getSession, isStaff } from "@/lib/session";
import { DemoBanner } from "@/components/demo-banner";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { companyName, fullName, role } = await getSession();

  const links = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/jobs", label: "Jobs" },
    ...(isStaff(role)
      ? [
          { href: "/customers", label: "Customers" },
          { href: "/services", label: "Services" },
          { href: "/invoices", label: "Invoices" },
          ...(role === "owner" ? [{ href: "/team", label: "Team" }] : []),
        ]
      : []),
  ];

  return (
    <div className="flex flex-1 flex-col">
      <DemoBanner returnTo={role === "technician" ? "/jobs" : "/dashboard"} />
      <header className="border-b border-neutral-200 dark:border-neutral-800">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-6">
            <span className="font-semibold">{companyName}</span>
            <nav className="flex gap-4 text-sm">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="text-neutral-600 hover:text-foreground dark:text-neutral-400"
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-neutral-600 dark:text-neutral-400">
              {fullName} · {role}
            </span>
            <form action="/auth/signout" method="post">
              <button className="rounded-lg border border-neutral-300 px-3 py-1.5">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-8">
        {children}
      </div>
    </div>
  );
}
