import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { Card } from "@/components/ui";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const { supabase, role, companyId } = await getSession();
  if (role !== "owner") redirect("/dashboard");

  const { data } = await supabase
    .from("companies")
    .select("name, brand_color, logo_url, phone, email")
    .eq("id", companyId)
    .single();

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Your logo and colour appear in the menu, on quotes and in the customer portal.
        </p>
      </div>
      <Card>
        <SettingsForm
          initial={{
            name: (data?.name as string) ?? "",
            brandColor: (data?.brand_color as string) ?? "#047857",
            phone: (data?.phone as string | null) ?? "",
            email: (data?.email as string | null) ?? "",
            logoUrl: (data?.logo_url as string | null) ?? null,
          }}
        />
      </Card>
    </>
  );
}
