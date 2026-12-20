import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { Card, inputClass } from "@/components/ui";
import { updatePart } from "./actions";
import { NewPartForm } from "./new-part-form";

export default async function InventoryPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");

  const { data } = await supabase
    .from("parts")
    .select("id, name, sku, unit_price_cents, cost_cents, stock, low_stock_threshold")
    .order("name");
  const parts = data ?? [];
  const low = parts.filter((p) => p.stock <= p.low_stock_threshold);
  const value = parts.reduce((sum, p) => sum + Math.max(p.stock, 0) * p.cost_cents, 0);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Price book</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {parts.length} parts · stock value {formatMoney(value)}
        </p>
      </div>

      {low.length > 0 && (
        <p role="status" className="rounded-lg bg-amber-100 px-4 py-2 text-sm text-amber-900">
          Running low: {low.map((p) => `${p.name} (${p.stock})`).join(", ")}
        </p>
      )}

      <Card>
        {parts.length === 0 ? (
          <p className="text-sm text-neutral-600">No parts yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {parts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-neutral-500">
                    {p.sku ?? "No SKU"}
                    {p.stock <= p.low_stock_threshold && <span className="ml-2 text-amber-700">Low stock</span>}
                  </p>
                </div>
                <form action={updatePart} className="flex flex-wrap items-end gap-2 text-xs text-neutral-500">
                  <input type="hidden" name="partId" value={p.id} />
                  {[
                    { name: "price", label: "Price", value: (p.unit_price_cents / 100).toFixed(2), step: "0.01" },
                    { name: "cost", label: "Cost", value: (p.cost_cents / 100).toFixed(2), step: "0.01" },
                    { name: "stock", label: "Stock", value: String(Math.max(p.stock, 0)), step: "1" },
                  ].map((f) => (
                    <label key={f.name} className="flex flex-col gap-1">
                      {f.label}
                      <input
                        key={f.value}
                        name={f.name}
                        type="number"
                        min="0"
                        step={f.step}
                        defaultValue={f.value}
                        className={`${inputClass} w-24`}
                      />
                    </label>
                  ))}
                  <button className="rounded-lg border border-neutral-300 px-3 py-2 text-sm">Save</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">Add a part</h2>
        <NewPartForm />
      </Card>
    </>
  );
}
