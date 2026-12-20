import { describe, expect, it } from "vitest";
import { depositCents, invoiceDue } from "@/lib/payments";
import { profit, revenueByMonth, workedMinutes } from "@/lib/reports";
import { distanceKm, orderByNearest, planTimes } from "@/lib/geo";
import { everyLabel, yearlyValueCents } from "@/lib/plans";
import { accountingCsv, type ExportInvoice } from "@/lib/accounting";

describe("invoiceDue", () => {
  it("asks for the deposit first, then the balance", () => {
    expect(invoiceDue(10000, 3000, 0)).toEqual({ balance: 10000, due: 3000, isDeposit: true });
    expect(invoiceDue(10000, 3000, 1000)).toEqual({ balance: 9000, due: 2000, isDeposit: true });
    expect(invoiceDue(10000, 3000, 3000)).toEqual({ balance: 7000, due: 7000, isDeposit: false });
  });

  it("never goes below zero", () => {
    expect(invoiceDue(10000, 0, 12000)).toEqual({ balance: 0, due: 0, isDeposit: false });
  });

  it("rounds a percentage deposit to the cent", () => {
    expect(depositCents(33333, 30)).toBe(10000);
    expect(depositCents(10000, 0)).toBe(0);
  });
});

describe("reports", () => {
  it("sums money by month and keeps empty months", () => {
    const rows = [
      { amount_cents: 100, created_at: "2026-10-03T10:00:00Z" },
      { amount_cents: 200, created_at: "2026-12-01T00:00:00Z" },
      { amount_cents: 999, created_at: "2025-12-01T00:00:00Z" },
    ];
    expect(revenueByMonth(rows, 3, new Date("2026-12-20T00:00:00Z"))).toEqual([
      { month: "2026-10", cents: 100 },
      { month: "2026-11", cents: 0 },
      { month: "2026-12", cents: 200 },
    ]);
  });

  it("measures time on site only when a job started and finished", () => {
    const minutes = workedMinutes([
      { job_id: "a", kind: "started", at: "2026-12-01T10:00:00Z" },
      { job_id: "a", kind: "finished", at: "2026-12-01T11:30:00Z" },
      { job_id: "b", kind: "started", at: "2026-12-01T10:00:00Z" },
    ]);
    expect([...minutes]).toEqual([["a", 90]]);
  });

  it("takes labor and parts out of revenue", () => {
    expect(profit({ revenueCents: 20000, minutes: 90, hourlyCostCents: 3000, partsCostCents: 1500 })).toEqual({
      laborCents: 4500,
      profitCents: 14000,
      margin: 70,
    });
  });
});

describe("routes", () => {
  const austin = { lat: 30.2672, lng: -97.7431 };
  const roundRock = { lat: 30.5083, lng: -97.6789 };
  const near = { lat: 30.28, lng: -97.74 };

  it("measures real distances", () => {
    expect(distanceKm(austin, roundRock)).toBeGreaterThan(26);
    expect(distanceKm(austin, roundRock)).toBeLessThan(29);
  });

  it("drives to the closest stop first", () => {
    expect(orderByNearest(austin, [roundRock, near])).toEqual([near, roundRock]);
  });

  it("leaves time for the job and the drive, in quarter hours", () => {
    const start = Date.parse("2026-12-20T15:00:00Z");
    const times = planTimes(start, [
      { ...near, minutes: 60 },
      { ...roundRock, minutes: 30 },
    ]);
    expect(times[0]).toBe(start);
    expect(new Date(times[1]).toISOString()).toBe("2026-12-20T17:00:00.000Z");
  });
});

describe("maintenance plans", () => {
  it("describes the repeat", () => {
    expect(everyLabel(1, "month")).toBe("Every month");
    expect(everyLabel(6, "month")).toBe("Every 6 months");
  });

  it("values a year of visits", () => {
    expect(yearlyValueCents(10000, 6, "month")).toBe(20000);
    expect(yearlyValueCents(1000, 2, "week")).toBe(26000);
  });
});

describe("accounting export", () => {
  const invoice = (status: string): ExportInvoice => ({
    id: "abcdef12-0000-0000-0000-000000000000",
    status,
    total_cents: 5000,
    created_at: "2026-12-01T10:00:00Z",
    due_date: "2026-12-15",
    paid_at: null,
    customers: { name: "=cmd", email: "a@example.com" },
    invoice_items: [{ description: "Tune-up", quantity: 2, unit_price_cents: 2500 }],
  });

  it("writes one QuickBooks row per line and leaves drafts out", () => {
    const lines = accountingCsv("quickbooks", [invoice("sent"), invoice("draft"), invoice("void")]).split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"INV-ABCDEF12"');
    expect(lines[1]).toContain('"2","25.00","50.00"');
  });

  it("guards Xero cells against spreadsheet formulas", () => {
    expect(accountingCsv("xero", [invoice("paid")])).toContain(`"'=cmd"`);
  });
});
