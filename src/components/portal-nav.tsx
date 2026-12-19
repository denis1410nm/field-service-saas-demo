"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, FileText, Inbox, Phone, Receipt, type LucideIcon } from "lucide-react";

const ITEMS: { href: string; label: string; Icon: LucideIcon; badgeKey?: "quotes" | "invoices" }[] = [
  { href: "/portal", label: "Appointments", Icon: CalendarDays },
  { href: "/portal/requests", label: "Requests", Icon: Inbox },
  { href: "/portal/quotes", label: "Quotes", Icon: FileText, badgeKey: "quotes" },
  { href: "/portal/invoices", label: "Invoices", Icon: Receipt, badgeKey: "invoices" },
  { href: "/portal/contact", label: "Contact", Icon: Phone },
];

export function PortalNav({
  variant,
  badges,
}: {
  variant: "side" | "bottom";
  badges: { quotes: number; invoices: number };
}) {
  const pathname = usePathname();
  const active = (href: string) =>
    href === "/portal" ? pathname === "/portal" : pathname === href || pathname.startsWith(`${href}/`);

  if (variant === "bottom") {
    return (
      <nav
        aria-label="Portal"
        className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-neutral-800 dark:bg-neutral-950"
      >
        {ITEMS.map(({ href, label, Icon, badgeKey }) => {
          const n = badgeKey ? badges[badgeKey] : 0;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              className={`relative flex min-h-14 min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 text-[11px] font-medium ${
                active(href) ? "text-brand" : "text-neutral-500"
              }`}
            >
              <Icon className="h-6 w-6" aria-hidden />
              {label}
              {n > 0 && (
                <span className="absolute right-3 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] text-white">
                  {n}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="Portal" className="flex flex-col gap-1">
      {ITEMS.map(({ href, label, Icon, badgeKey }) => {
        const n = badgeKey ? badges[badgeKey] : 0;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active(href) ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
              active(href)
                ? "bg-brand text-white"
                : "text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span className="flex-1">{label}</span>
            {n > 0 && (
              <span className="rounded-full bg-rose-600 px-2 text-xs text-white">{n}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
