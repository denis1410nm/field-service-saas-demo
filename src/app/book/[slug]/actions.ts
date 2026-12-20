"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type BookingState = { error?: string; ok?: boolean };

const schema = z.object({
  slug: z.string().max(40),
  name: z.string().trim().min(2, "Enter your name.").max(120),
  email: z.string().trim().email("Enter a valid email.").max(160),
  phone: z.string().trim().max(40),
  address: z.string().trim().min(5, "Enter the full address.").max(200),
  description: z.string().trim().min(3, "Tell us what you need.").max(2000),
  serviceId: z.string().uuid().or(z.literal("")),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
  window: z.enum(["any", "morning", "afternoon"]),
});

export async function bookService(_prev: BookingState, formData: FormData): Promise<BookingState> {
  // Hidden field only bots fill in: pretend it worked.
  if (formData.get("website")) return { ok: true };
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("book_service", {
    p_slug: v.slug,
    p_name: v.name,
    p_email: v.email,
    p_phone: v.phone,
    p_address: v.address,
    p_description: v.description,
    p_service: v.serviceId || null,
    p_date: v.date || null,
    p_window: v.window,
  });
  if (error) {
    return {
      error: error.message.includes("too many")
        ? "We already received several requests. Please call us."
        : "Could not send your request. Please try again.",
    };
  }
  return { ok: true };
}
