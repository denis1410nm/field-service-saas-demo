import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "owner" | "dispatcher" | "technician";

/**
 * Signed-in user, their profile and company. Redirects when missing.
 * Cached per request so layouts and pages can both call it.
 */
export const getSession = cache(async () => {
  const supabase = await createClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, company_id, companies(name, brand_color, logo_url)")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (!profile) {
    // Customers invited to the portal have no company profile.
    const { data: isCustomer } = await supabase.rpc("is_portal_customer");
    redirect(isCustomer ? "/portal" : "/onboarding");
  }

  const company = Array.isArray(profile.companies)
    ? profile.companies[0]
    : profile.companies;

  return {
    supabase,
    userId: userData.user.id,
    companyId: profile.company_id as string,
    role: profile.role as Role,
    fullName: (profile.full_name as string | null) ?? "",
    companyName: (company?.name as string | undefined) ?? "",
    brandColor: (company?.brand_color as string | undefined) ?? "#047857",
    logoUrl: (company?.logo_url as string | null | undefined) ?? null,
  };
});

export function isStaff(role: Role) {
  return role === "owner" || role === "dispatcher";
}
