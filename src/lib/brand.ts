import type { CSSProperties } from "react";

export const DEFAULT_BRAND = "#047857";

export const BRAND_SWATCHES = [
  "#047857", // green
  "#2563eb", // blue
  "#7c3aed", // violet
  "#db2777", // pink
  "#ea580c", // orange
  "#0e7490", // teal
  "#b91c1c", // red
  "#334155", // slate
] as const;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

/** Inline style that re-colours everything using the `brand` utilities. */
export function brandStyle(color: string | null | undefined): CSSProperties {
  return { ["--brand" as string]: isHexColor(color) ? color : DEFAULT_BRAND };
}
