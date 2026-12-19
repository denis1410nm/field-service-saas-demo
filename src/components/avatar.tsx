// A fixed palette so each person keeps the same colour everywhere
// (schedule blocks, avatars, job rows).
export const PALETTE = [
  { bg: "bg-blue-600", soft: "bg-blue-50 border-blue-300 text-blue-900", hex: "#2563eb" },
  { bg: "bg-amber-600", soft: "bg-amber-50 border-amber-300 text-amber-900", hex: "#d97706" },
  { bg: "bg-fuchsia-700", soft: "bg-fuchsia-50 border-fuchsia-300 text-fuchsia-900", hex: "#a21caf" },
  { bg: "bg-emerald-600", soft: "bg-emerald-50 border-emerald-300 text-emerald-900", hex: "#059669" },
  { bg: "bg-rose-600", soft: "bg-rose-50 border-rose-300 text-rose-900", hex: "#e11d48" },
  { bg: "bg-cyan-700", soft: "bg-cyan-50 border-cyan-300 text-cyan-900", hex: "#0e7490" },
  { bg: "bg-violet-600", soft: "bg-violet-50 border-violet-300 text-violet-900", hex: "#7c3aed" },
] as const;

export function colorFor(key: string | null | undefined) {
  if (!key) return { bg: "bg-neutral-500", soft: "bg-neutral-100 border-neutral-300 text-neutral-800", hex: "#737373" };
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function initials(name: string | null | undefined) {
  const parts = (name ?? "?").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({
  id,
  name,
  size = "md",
}: {
  id: string | null | undefined;
  name: string | null | undefined;
  size?: "sm" | "md";
}) {
  const c = colorFor(id);
  const dims = size === "sm" ? "h-6 w-6 text-[10px]" : "h-8 w-8 text-xs";
  return (
    <span
      title={name ?? "Unassigned"}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${c.bg} ${dims}`}
    >
      {initials(name)}
    </span>
  );
}
