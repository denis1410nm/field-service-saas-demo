"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  ListChecks,
  MapPinned,
  MessageSquare,
  Package,
  Repeat,
  Search,
  FileText,
  Inbox,
  LayoutDashboard,
  Receipt,
  Settings,
  ClipboardList,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type NavKey =
  | "dashboard"
  | "schedule"
  | "jobs"
  | "customers"
  | "services"
  | "invoices"
  | "team"
  | "settings"
  | "requests"
  | "quotes"
  | "map"
  | "plans"
  | "inventory"
  | "messages"
  | "reports"
  | "search"
  | "forms";

const ITEMS: Record<NavKey, { href: string; label: string; Icon: LucideIcon }> = {
  dashboard: { href: "/dashboard", label: "Home", Icon: LayoutDashboard },
  schedule: { href: "/schedule", label: "Schedule", Icon: CalendarDays },
  jobs: { href: "/jobs", label: "Jobs", Icon: Wrench },
  customers: { href: "/customers", label: "Customers", Icon: Users },
  services: { href: "/services", label: "Services", Icon: ClipboardList },
  invoices: { href: "/invoices", label: "Invoices", Icon: Receipt },
  team: { href: "/team", label: "Team", Icon: UserCog },
  settings: { href: "/settings", label: "Settings", Icon: Settings },
  requests: { href: "/requests", label: "Requests", Icon: Inbox },
  quotes: { href: "/quotes", label: "Quotes", Icon: FileText },
  map: { href: "/map", label: "Map", Icon: MapPinned },
  plans: { href: "/plans", label: "Plans", Icon: Repeat },
  inventory: { href: "/inventory", label: "Price book", Icon: Package },
  messages: { href: "/messages", label: "Messages", Icon: MessageSquare },
  reports: { href: "/reports", label: "Reports", Icon: BarChart3 },
  search: { href: "/search", label: "Search", Icon: Search },
  forms: { href: "/forms", label: "Forms", Icon: ListChecks },
};

function useActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ keys }: { keys: NavKey[] }) {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {keys.map((k) => {
        const { href, label, Icon } = ITEMS[k];
        const active = isActive(href);
        return (
          <Link
            key={k}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "bg-brand text-white"
                : "text-neutral-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Phone navigation: big touch targets, reachable with a thumb. */
export function BottomNav({ keys }: { keys: NavKey[] }) {
  const isActive = useActive();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden dark:border-neutral-800 dark:bg-neutral-950"
    >
      {keys.map((k) => {
        const { href, label, Icon } = ITEMS[k];
        const active = isActive(href);
        return (
          <Link
            key={k}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-14 min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 text-[11px] font-medium ${
              active ? "text-brand" : "text-neutral-500"
            }`}
          >
            <Icon className="h-6 w-6" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
