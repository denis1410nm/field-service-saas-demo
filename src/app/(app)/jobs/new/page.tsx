import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { Card } from "@/components/ui";
import { NewJobForm } from "./new-job-form";

type LocationRow = {
  id: string;
  address: string;
  customers: { name: string } | null;
};

export default async function NewJobPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");

  const [locations, services, people] = await Promise.all([
    supabase.from("locations").select("id, address, customers(name)"),
    supabase.from("services").select("id, name").eq("active", true),
    supabase.from("profiles").select("id, full_name, role"),
  ]);

  const locationOptions = ((locations.data ?? []) as unknown as LocationRow[]).map(
    (l) => ({ id: l.id, label: `${l.customers?.name ?? "?"} — ${l.address}` }),
  );
  const serviceOptions = (services.data ?? []).map((s) => ({
    id: s.id as string,
    label: s.name as string,
  }));
  const staffOptions = (people.data ?? []).map((p) => ({
    id: p.id as string,
    label: `${p.full_name ?? "Unnamed"} (${p.role})`,
  }));

  return (
    <>
      <h1 className="text-2xl font-semibold">New job</h1>
      {locationOptions.length === 0 ? (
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
          <NewJobForm
            locations={locationOptions}
            services={serviceOptions}
            staff={staffOptions}
          />
        </Card>
      )}
    </>
  );
}
