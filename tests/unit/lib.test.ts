import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/redirect";
import { csvCell } from "@/lib/csv";
import { formatMoney } from "@/lib/format";
import { newInviteToken } from "@/lib/invites";

describe("safeNext (open redirect guard)", () => {
  it("allows same-site paths", () => {
    expect(safeNext("/join/abc")).toBe("/join/abc");
    expect(safeNext("/jobs?x=1")).toBe("/jobs?x=1");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "",
    undefined,
    null,
    42,
  ])("rejects %s", (value) => {
    expect(safeNext(value)).toBe("/dashboard");
  });

  it("uses the supplied fallback", () => {
    expect(safeNext("//x", "/onboarding")).toBe("/onboarding");
  });
});

describe("csvCell (formula injection guard)", () => {
  it("quotes plain values", () => {
    expect(csvCell("Maria Lopez")).toBe('"Maria Lopez"');
    expect(csvCell(174.5)).toBe('"174.5"');
    expect(csvCell(null)).toBe('""');
  });

  it("escapes embedded quotes", () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it.each(["=SUM(A1)", "+1+1", "-2", "@cmd", "\tx"])(
    "neutralises formula starter %j",
    (value) => {
      expect(csvCell(value).startsWith(`"'`)).toBe(true);
    },
  );
});

describe("formatMoney", () => {
  it("formats cents as USD", () => {
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(12900)).toBe("$129.00");
    expect(formatMoney(17450)).toBe("$174.50");
  });
});

describe("newInviteToken", () => {
  it("returns a long random token with a matching SHA-256 hash", () => {
    const { token, hash, link } = newInviteToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(link.endsWith(`/join/${token}`)).toBe(true);
  });

  it("never repeats", () => {
    const tokens = new Set(Array.from({ length: 200 }, () => newInviteToken().token));
    expect(tokens.size).toBe(200);
  });

  it("does not put the raw token in the hash", () => {
    const { token, hash } = newInviteToken();
    expect(hash).not.toContain(token);
  });
});
