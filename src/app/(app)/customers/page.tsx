import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { Card } from "@/components/ui";
import { NewCustomerForm } from "./new-customer-form";
import { CustomerInviteButton } from "@/components/invite-form";
import { createCustomerInvite } from "../team/actions";
import { Avatar } from "@/components/avatar";
import { inputClass } from "@/components/ui";
import { updateCustomerTags } from "./actions";

type CustomerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  tags: string[];
  locations: { id: string; address: string }[];
};

export default async function CustomersPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("customers")
    .select("id, name, email, phone, tags, locations(id, address)")
    .order("created_at", { ascending: false });
  const customers = (data ?? []) as CustomerRow[];

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Customers</h1>
        <Link href="/customers/import" className="rounded-lg border border-neutral-300 px-3 py-2 text-sm">
          Import CSV
        </Link>
      </div>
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
              <li key={c.id} className="flex gap-4 py-4">
                <Avatar id={c.id} name={c.name} />
                <div className="min-w-0 flex-1">
                <Link href={`/customers/${c.id}`} className="font-medium underline">{c.name}</Link>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  {[c.phone, c.email].filter(Boolean).join(" · ")}
                </p>
                {c.locations.map((l) => (
                  <p key={l.id} className="text-sm">
                    {l.address}
                  </p>
                ))}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {c.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                    >
                      {t}
                    </span>
                  ))}
                  <form action={updateCustomerTags} className="flex items-center gap-1.5">
                    <input type="hidden" name="customerId" value={c.id} />
                    <input
                      name="tags"
                      defaultValue={c.tags.join(", ")}
                      placeholder="Edit tags"
                      aria-label={`Tags for ${c.name}`}
                      className={`${inputClass} w-40 py-1 text-xs`}
                    />
                    <button className="text-xs underline">Save</button>
                  </form>
                </div>
                <div className="mt-2">
                  <CustomerInviteButton
                    action={createCustomerInvite}
                    customerId={c.id}
                  />
                </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
