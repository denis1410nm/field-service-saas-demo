"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { draftQuoteLines, type DraftLine, type ImageInput } from "@/lib/ai-quote";

export type AiState = { error?: string; message?: string };

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export async function draftWithAi(_prev: AiState, formData: FormData): Promise<AiState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };
  const parsed = z
    .object({ quoteId: z.string().uuid(), description: z.string().trim().min(10, "Describe the job in a sentence or two.").max(2000) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { quoteId, description } = parsed.data;

  const { data: quote } = await supabase.from("quotes").select("status").eq("id", quoteId).single();
  if (!quote || (quote.status !== "draft" && quote.status !== "changes_requested")) return { error: "This quote cannot be edited." };

  const [services, parts, { data: isDemo }] = await Promise.all([
    supabase.from("services").select("name, default_price_cents").eq("active", true),
    supabase.from("parts").select("name, unit_price_cents"),
    supabase.rpc("is_demo"),
  ]);

  let lines: DraftLine[];
  let sample = false;
  // The public demo never spends money: it shows a fixed example instead.
  if (isDemo || !process.env.ANTHROPIC_API_KEY) {
    if (!isDemo) return { error: "AI drafting is not set up. Add ANTHROPIC_API_KEY on the server." };
    sample = true;
    const first = services.data?.[0];
    lines = [
      { description: first?.name ?? "Diagnostic visit", quantity: 1, unit_price_cents: first?.default_price_cents ?? 9900, optional: false },
      { description: "Parts and materials (estimate)", quantity: 1, unit_price_cents: 8500, optional: false },
      { description: "Annual maintenance visit", quantity: 1, unit_price_cents: 14900, optional: true },
    ];
  } else {
    const { data: allowed } = await supabase.rpc("claim_ai_draft");
    if (!allowed) return { error: "Daily limit of AI drafts reached." };
    let image: ImageInput | undefined;
    const file = formData.get("photo");
    if (file instanceof File && file.size > 0) {
      const type = IMAGE_TYPES.find((t) => t === file.type);
      if (!type || file.size > 4_000_000) return { error: "The photo must be a JPG, PNG or WebP under 4 MB." };
      image = { mediaType: type, data: Buffer.from(await file.arrayBuffer()).toString("base64") };
    }
    const priceList = [
      ...(services.data ?? []).map((s) => `${s.name}: $${(s.default_price_cents / 100).toFixed(2)}`),
      ...(parts.data ?? []).map((p) => `${p.name}: $${(p.unit_price_cents / 100).toFixed(2)}`),
    ].join("\n");
    try {
      lines = await draftQuoteLines({ description, priceList, image });
    } catch (e) {
      console.error("draftWithAi failed:", e instanceof Error ? e.message : e);
      return { error: "The AI service did not answer. Try again." };
    }
  }
  if (!lines.length) return { error: "No lines came back. Describe the job differently." };

  const { count } = await supabase.from("quote_items").select("id", { count: "exact", head: true }).eq("quote_id", quoteId);
  await supabase.from("quote_items").insert(
    lines.map((l, i) => ({ company_id: companyId, quote_id: quoteId, ...l, position: (count ?? 0) + i })),
  );
  revalidatePath(`/quotes/${quoteId}`);
  return { message: `${sample ? "Demo sample (no AI call): " : ""}added ${lines.length} lines. Check them before sending.` };
}
