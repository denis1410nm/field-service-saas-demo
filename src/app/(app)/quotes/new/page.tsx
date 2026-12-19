import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { Card } from "@/components/ui";
import { NewQuoteForm } from "./new-quote-form";

type LocationRow = { id: string; address: string; customer_id: string; customers: { name: string } | null };

export default async function NewQuotePage({
  searchParams,
}: {
  searchParams: Promise<{ requestId?: string }>;
}) {
  const { requestId } = await searchParams;
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("locations")
    .select("id, address, customer_id, customers(name)");
  const locations = (data ?? []) as unknown as LocationRow[];

  // Coming from a customer request: pre-fill what they asked for.
  let defaults = { requestId: "", locationId: "", title: "", intro: "" };
  if (requestId) {
    const { data: req } = await supabase
      .from("service_requests")
      .select("id, customer_id, location_id, description, services(name)")
      .eq("id", requestId)
      .maybeSingle();
    if (req) {
      const svc = Array.isArray(req.services) ? req.services[0] : req.services;
      const loc =
        (req.location_id as string | null) ??
        locations.find((l) => l.customer_id === req.customer_id)?.id ??
        "";
      defaults = {
        requestId: req.id as string,
        locationId: loc,
        title: (svc?.name as string | undefined) ?? "Requested service",
        intro: req.description as string,
      };
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">New quote</h1>
      {locations.length === 0 ? (
        <Card>
          <p>
            Add a customer first.{" "}
            <Link href="/customers" className="underline">
              Go to customers
            </Link>
          </p>
        </Card>
      ) : (
        <Card>
          <NewQuoteForm
            locations={locations.map((l) => ({
              id: l.id,
              label: `${l.customers?.name ?? "?"} - ${l.address}`,
            }))}
            defaults={defaults}
          />
        </Card>
      )}
    </>
  );
}
