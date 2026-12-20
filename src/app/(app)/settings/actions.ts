"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { isHexColor } from "@/lib/brand";

export type SettingsState = { error?: string; ok?: boolean };

const schema = z.object({
  name: z.string().trim().min(2, "Enter the company name.").max(120),
  brandColor: z.string().refine(isHexColor, "Pick a valid colour."),
  phone: z.string().trim().max(40),
  email: z.string().trim().email("Invalid email.").or(z.literal("")),
});

const MAX_LOGO_BYTES = 1024 * 1024;
const LOGO_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function saveSettings(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const { supabase, companyId, role } = await getSession();
  if (role !== "owner") return { error: "Only the owner can change settings." };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  let logoUrl: string | undefined;
  const file = formData.get("logo");
  if (file instanceof File && file.size > 0) {
    // The public demo is shared by every visitor: no file hosting there.
    const { data: isDemo } = await supabase.rpc("is_demo");
    if (isDemo) return { error: "Logo upload is turned off in the public demo." };

    const ext = LOGO_TYPES[file.type];
    if (!ext) return { error: "Logo must be a PNG, JPG or WebP image." };
    if (file.size > MAX_LOGO_BYTES) return { error: "Logo must be 1 MB or smaller." };

    // Path starts with the company id so storage policies can scope writes.
    const path = `${companyId}/${randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("logos")
      .upload(path, file, { contentType: file.type });
    if (error) return { error: "Could not upload the logo." };
    logoUrl = supabase.storage.from("logos").getPublicUrl(path).data.publicUrl;
  }

  const removeLogo = formData.get("removeLogo") === "on";
  const { error } = await supabase
    .from("companies")
    .update({
      name: v.name,
      brand_color: v.brandColor,
      phone: v.phone || null,
      email: v.email || null,
      ...(logoUrl ? { logo_url: logoUrl } : removeLogo ? { logo_url: null } : {}),
    })
    .eq("id", companyId);
  if (error) return { error: "Could not save the settings." };

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveBooking(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (role !== "owner") return;
  const parsed = z
    .object({ slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  // The demo link is printed on the demo home page: keep it stable.
  const { data: isDemo } = await supabase.rpc("is_demo");
  await supabase
    .from("companies")
    .update({
      ...(isDemo ? {} : { slug: parsed.data.slug }),
      booking_enabled: formData.get("enabled") === "on",
    })
    .eq("id", companyId);
  revalidatePath("/settings");
}
