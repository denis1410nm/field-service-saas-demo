"use client";

import { formatDateTime } from "@/lib/format";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * A date and time in the viewer's time zone. The server runs in UTC, so it
 * leaves the text empty and the browser fills it in.
 */
export function Time({ value }: { value: string | null | undefined }) {
  const hydrated = useHydrated();
  if (!value) return <>Not scheduled</>;
  return <time dateTime={value}>{hydrated ? formatDateTime(value) : "…"}</time>;
}
