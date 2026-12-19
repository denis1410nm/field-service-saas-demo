import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui";
import { NewServiceForm } from "./new-service-form";

type ServiceRow = {
  id: string;
  name: string;
  default_price_cents: number;
  checklist: string[];
};

export default async function ServicesPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("services")
    .select("id, name, default_price_cents, checklist")
    .order("name");
  const services = (data ?? []) as ServiceRow[];

  return (
    <>
      <h1 className="text-2xl font-semibold">Services</h1>
      <Card>
        <h2 className="mb-4 font-medium">New service</h2>
        <NewServiceForm />
      </Card>

      <Card>
        {services.length === 0 ? (
          <p className="text-neutral-600 dark:text-neutral-400">
            No services yet. Add the services you sell, with a checklist for
            technicians.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {services.map((s) => (
              <li key={s.id} className="py-3">
                <p className="font-medium">
                  {s.name}{" "}
                  <span className="font-normal text-neutral-600 dark:text-neutral-400">
                    · {formatMoney(s.default_price_cents)}
                  </span>
                </p>
                {s.checklist.length > 0 && (
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    {s.checklist.length} checklist steps
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
