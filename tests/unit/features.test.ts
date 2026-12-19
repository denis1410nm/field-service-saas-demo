import { describe, expect, it } from "vitest";
import { quoteTotals } from "@/lib/quotes";
import { parseTags } from "@/lib/tags";
import { routeUrl, searchUrl } from "@/lib/maps";
import { brandStyle, isHexColor, DEFAULT_BRAND } from "@/lib/brand";

describe("quoteTotals", () => {
  const items = [
    { quantity: 1, unit_price_cents: 315000, optional: false, selected: true },
    { quantity: 1, unit_price_cents: 120000, optional: false, selected: true },
    { quantity: 1, unit_price_cents: 45000, optional: true, selected: true },
    { quantity: 1, unit_price_cents: 18900, optional: true, selected: false },
  ];

  it("counts required items and chosen extras only", () => {
    expect(quoteTotals(items, 0)).toEqual({ subtotal: 480000, tax: 0, total: 480000 });
  });

  it("adds tax in basis points, rounded to the cent", () => {
    expect(quoteTotals(items, 825)).toEqual({ subtotal: 480000, tax: 39600, total: 519600 });
    expect(quoteTotals([{ quantity: 1, unit_price_cents: 498900, optional: false, selected: true }], 825).tax).toBe(41159);
  });

  it("multiplies by quantity", () => {
    expect(quoteTotals([{ quantity: 3, unit_price_cents: 1000, optional: false, selected: true }], 0).total).toBe(3000);
  });

  it("ignores an extra that is not selected", () => {
    const only = [{ quantity: 1, unit_price_cents: 500, optional: true, selected: false }];
    expect(quoteTotals(only, 1000).total).toBe(0);
  });
});

describe("parseTags", () => {
  it("splits, trims and removes duplicates", () => {
    expect(parseTags(" Gold member, Dog ,Gold member,, ")).toEqual(["Gold member", "Dog"]);
  });

  it("limits the number and length of tags", () => {
    expect(parseTags("a,b,c,d,e,f,g,h")).toHaveLength(6);
    expect(parseTags("x".repeat(60))[0]).toHaveLength(24);
  });
});

describe("maps links", () => {
  it("builds a search link for one address", () => {
    expect(searchUrl("42 Oak St, Austin")).toBe("https://www.google.com/maps/search/?api=1&query=42%20Oak%20St%2C%20Austin");
  });

  it("builds a multi-stop driving route", () => {
    const url = routeUrl(["A st", "B st", "C st", "D st"])!;
    expect(url).toContain("origin=A%20st");
    expect(url).toContain("destination=D%20st");
    expect(decodeURIComponent(url)).toContain("waypoints=B st|C st");
  });

  it("returns nothing for no stops and a search for one stop", () => {
    expect(routeUrl([])).toBeNull();
    expect(routeUrl(["Only st"])).toContain("/maps/search/");
  });
});

describe("brand colour", () => {
  it("accepts only 6-digit hex colours", () => {
    expect(isHexColor("#2563eb")).toBe(true);
    for (const bad of ["red", "#fff", "2563eb", "#2563ebff", "url(x)", "", null, undefined, 5]) {
      expect(isHexColor(bad)).toBe(false);
    }
  });

  it("falls back to the default and never injects a raw value", () => {
    expect(brandStyle("#2563eb")).toEqual({ "--brand": "#2563eb" });
    expect(brandStyle("red; background:url(x)")).toEqual({ "--brand": DEFAULT_BRAND });
    expect(brandStyle(null)).toEqual({ "--brand": DEFAULT_BRAND });
  });
});
