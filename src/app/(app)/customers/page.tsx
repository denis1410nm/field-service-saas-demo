import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { Card } from "@/components/ui";
import { NewCustomerForm } from "./new-customer-form";
import { CustomerInviteButton } from "@/components/invite-form";
import { createCustomerInvite } from "../team/actions";

type CustomerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  locations: { id: string; address: string }[];
};

export default async function CustomersPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("customers")
    .select("id, name, email, phone, locations(id, address)")
    .order("created_at", { ascending: false });
  const customers = (data ?? []) as CustomerRow[];

  return (
    <>
      <h1 className="text-2xl font-semibold">Customers</h1>
      <Card>
        <h2 className="mb-4 font-medium">New customer</h2>
        <NewCustomerForm />
      </Card>

      <Card>
        {customers.length === 0 ? (
          <p className="text-neutral-600 dark:text-neutral-400">
            No customers yet. Add your first one above.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {customers.map((c) => (
              <li key={c.id} className="py-3">
                <p className="font-medium">{c.name}</p>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  {[c.phone, c.email].filter(Boolean).join(" · ")}
                </p>
                {c.locations.map((l) => (
                  <p key={l.id} className="text-sm">
                    {l.address}
                  </p>
                ))}
                <div className="mt-2">
                  <CustomerInviteButton
                    action={createCustomerInvite}
                    customerId={c.id}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
