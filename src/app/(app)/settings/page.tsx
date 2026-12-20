import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { Card, inputClass, primaryButton } from "@/components/ui";
import { saveBooking } from "./actions";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const { supabase, role, companyId } = await getSession();
  if (role !== "owner") redirect("/dashboard");

  const { data } = await supabase
    .from("companies")
    .select("name, brand_color, logo_url, phone, email, slug, booking_enabled")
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
      <Card>
        <h2 className="mb-1 font-medium">Online booking</h2>
        <p className="mb-3 text-sm text-neutral-600">
          Put this link on your website. New requests arrive under Requests.
        </p>
        <form action={saveBooking} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Link name
            <span className="flex items-center gap-1">
              <span className="text-neutral-500">/book/</span>
              <input
                name="slug"
                required
                pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]"
                defaultValue={(data?.slug as string | null) ?? ""}
                placeholder="your-company"
                className={inputClass}
              />
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={Boolean(data?.booking_enabled)}
              className="h-5 w-5 accent-[var(--brand)]"
            />
            Accept online bookings
          </label>
          <button className={`${primaryButton} self-start`}>Save booking page</button>
        </form>
        {data?.booking_enabled && data.slug ? (
          <Link href={`/book/${data.slug}`} className="mt-3 inline-block text-sm underline">
            Open the booking page
          </Link>
        ) : null}
      </Card>
    </>
  );
}
