import { describe, expect, it } from "vitest";
import { parseCsv, toCustomers } from "@/lib/csv-parse";
import { parseFields } from "@/lib/forms";
import { unavailable } from "@/lib/availability";
import { likeTerm } from "@/lib/search";
import { quoteTotals, tiersIn } from "@/lib/quotes";
import { cleanLines } from "@/lib/ai-quote";

describe("CSV import", () => {
  it("reads quoted cells, both separators and Windows line ends", () => {
    expect(parseCsv('a,b\r\n"1, Elm","say ""hi"""\r\n')).toEqual([["a", "b"], ["1, Elm", 'say "hi"']]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("maps columns by header and counts incomplete rows", () => {
    const result = toCustomers(parseCsv("Customer,E-mail,Service address\nJane Doe,J@X.com,12 Elm Street\nBob,,\n"));
    expect(result).toEqual({
      rows: [{ name: "Jane Doe", email: "j@x.com", phone: "", address: "12 Elm Street", tags: "" }],
      skipped: 1,
    });
    expect(toCustomers(parseCsv("email\nx@y.com"))).toBeNull();
  });
});

describe("form fields", () => {
  it("reads label, type, unit and the required mark", () => {
    expect(parseFields("Pressure* | number | psi\n\nDrain clear | check\nNotes | banana")).toEqual([
      { label: "Pressure", type: "number", unit: "psi", required: true },
      { label: "Drain clear", type: "check", required: false },
      { label: "Notes", type: "text", required: false },
    ]);
  });
});

describe("availability", () => {
  const a = {
    hours: [{ profileId: "t", days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" }],
    off: [{ profileId: "t", from: "2026-12-28", to: "2026-12-29" }],
  };
  it("knows days off and booked time off", () => {
    expect(unavailable(a, "t", "2026-12-28")).toBe("Time off");
    expect(unavailable(a, "t", "2026-12-27")).toBe("Day off");
    expect(unavailable(a, "t", "2026-12-30")).toBeNull();
    expect(unavailable(a, "other", "2026-12-27")).toBeNull();
  });
});

describe("search input", () => {
  it("removes characters that would change the filter", () => {
    expect(likeTerm("o'neil),id.eq.1")).toBe("%o'neil id.eq.1%");
    expect(likeTerm("%_*")).toBeNull();
    expect(likeTerm("a")).toBeNull();
  });
});

describe("quote packages", () => {
  const line = (price: number, tier: "good" | "best" | null, optional = false, selected = true) => ({
    quantity: 1, unit_price_cents: price, optional, selected, tier,
  });
  const items = [line(100, null), line(1000, "good"), line(5000, "best"), line(50, null, true, false)];

  it("counts shared lines plus one package", () => {
    expect(tiersIn(items)).toEqual(["good", "best"]);
    expect(quoteTotals(items, 0).total).toBe(1100);
    expect(quoteTotals(items, 0, "best").total).toBe(5100);
  });
});

describe("AI draft lines", () => {
  it("clamps whatever comes back", () => {
    expect(
      cleanLines([
        { description: "  Fix  ", quantity: 0.2, unit_price_usd: -5, optional: false },
        { description: "", quantity: 1, unit_price_usd: 1, optional: false },
        { description: "Part", quantity: 3, unit_price_usd: 12.345, optional: true },
      ]),
    ).toEqual([
      { description: "Fix", quantity: 1, unit_price_cents: 0, optional: false },
      { description: "Part", quantity: 3, unit_price_cents: 1235, optional: true },
    ]);
  });
});
