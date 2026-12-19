import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_BRAND } from "@/lib/brand";

/**
 * Signed-in portal customer plus their company's public branding.
 * Staff are sent to the main app; strangers to onboarding.
 */
export const getPortalSession = cache(async () => {
  const supabase = await createClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (profile) redirect("/dashboard");

  // RLS returns only the customer records linked to this login.
  const { data: customers } = await supabase.from("customers").select("id, name, company_id");
  if (!customers?.length) redirect("/onboarding");

  const { data: rows } = await supabase.rpc("portal_company");
  const c = (rows as
    | { name: string; brand_color: string; logo_url: string | null; phone: string | null; email: string | null }[]
    | null)?.[0];

  return {
    supabase,
    user: userData.user,
    customer: customers[0] as { id: string; name: string; company_id: string },
    company: {
      name: c?.name ?? "Your service provider",
      brandColor: c?.brand_color ?? DEFAULT_BRAND,
      logoUrl: c?.logo_url ?? null,
      phone: c?.phone ?? null,
      email: c?.email ?? null,
    },
  };
});
