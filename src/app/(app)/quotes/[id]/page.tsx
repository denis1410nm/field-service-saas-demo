import Link from "next/link";
import { AiDraft } from "@/components/ai-draft";
import { notFound, redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { QuoteView } from "@/components/quote-view";
import { Card, inputClass, primaryButton } from "@/components/ui";
import type { QuoteItem } from "@/lib/quotes";
import {
  addQuoteItem,
  convertQuoteToJob,
  deleteQuoteItem,
  sendQuote,
  updateQuoteMeta,
} from "../actions";

type QuoteRow = {
  id: string;
  number: number;
  title: string;
  intro: string | null;
  terms: string | null;
  tax_bps: number;
  deposit_percent: number;
  chosen_tier: "good" | "better" | "best" | null;
  status: string;
  valid_until: string | null;
  signature_name: string | null;
  responded_at: string | null;
  customer_message: string | null;
  job_id: string | null;
  customers: { name: string } | null;
  locations: { address: string } | null;
};

export default async function QuotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, role, companyId } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const [quoteRes, itemsRes, companyRes] = await Promise.all([
    supabase
      .from("quotes")
      .select(
        "id, number, title, intro, terms, tax_bps, deposit_percent, chosen_tier, status, valid_until, signature_name, responded_at, customer_message, job_id, customers(name), locations(address)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("quote_items")
      .select("id, description, quantity, unit_price_cents, optional, selected, tier")
      .eq("quote_id", id)
      .order("position"),
    supabase
      .from("companies")
      .select("name, brand_color, logo_url, phone, email")
      .eq("id", companyId)
      .single(),
  ]);
  if (!quoteRes.data) notFound();
  const quote = quoteRes.data as unknown as QuoteRow;
  const items = (itemsRes.data ?? []) as QuoteItem[];
  const company = companyRes.data!;
  const editable = quote.status === "draft" || quote.status === "changes_requested";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/quotes" className="text-sm text-neutral-600 underline">
            ← All quotes
          </Link>
          <h1 className="mt-1 text-2xl font-semibold">
            Quote #{quote.number} · {quote.title}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <form action={sendQuote}>
              <input type="hidden" name="quoteId" value={quote.id} />
              <button className={primaryButton} disabled={items.length === 0}>
                Send to customer
              </button>
            </form>
          )}
          {quote.status === "approved" && !quote.job_id && (
            <form action={convertQuoteToJob}>
              <input type="hidden" name="quoteId" value={quote.id} />
              <button className={primaryButton}>Create job and invoice</button>
            </form>
          )}
          {quote.job_id && (
            <Link href={`/jobs/${quote.job_id}`} className="text-sm underline">
              View job
            </Link>
          )}
        </div>
      </div>

      {quote.status === "sent" && (
        <p className="rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-900">
          Sent. The customer can open it in their portal to approve or ask for changes.
        </p>
      )}

      {editable && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 font-medium">Details</h2>
            <form action={updateQuoteMeta} className="flex flex-col gap-3">
              <input type="hidden" name="quoteId" value={quote.id} />
              <label className="flex flex-col gap-1 text-sm">
                Title
                <input name="title" required defaultValue={quote.title} className={inputClass} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Introduction
                <textarea name="intro" rows={3} defaultValue={quote.intro ?? ""} className={inputClass} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Terms
                <textarea name="terms" rows={2} defaultValue={quote.terms ?? ""} className={inputClass} />
              </label>
              <div className="flex gap-3">
                <label className="flex flex-1 flex-col gap-1 text-sm">
                  Tax (%)
                  <input
                    name="taxPercent"
                    type="number"
                    min="0"
                    max="30"
                    step="0.01"
                    defaultValue={(quote.tax_bps / 100).toString()}
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-1 flex-col gap-1 text-sm">
                  Valid until
                  <input name="validUntil" type="date" defaultValue={quote.valid_until ?? ""} className={inputClass} />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-sm">
                Deposit on approval (%)
                <input
                  name="depositPercent"
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  defaultValue={quote.deposit_percent}
                  className={inputClass}
                />
              </label>
              <button className="self-start rounded-lg border border-neutral-300 px-4 py-2 text-sm">
                Save details
              </button>
            </form>
          </Card>

          <Card>
            <h2 className="mb-3 font-medium">Line items</h2>
            {items.length > 0 && (
              <ul className="mb-4 divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
                {items.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate">
                      {i.quantity} × {i.description}
                      {i.tier && <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs capitalize text-blue-900">{i.tier}</span>}
                      {i.optional && (
                        <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-xs dark:bg-neutral-800">
                          optional
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums">{formatMoney(i.quantity * i.unit_price_cents)}</span>
                    <form action={deleteQuoteItem}>
                      <input type="hidden" name="itemId" value={i.id} />
                      <input type="hidden" name="quoteId" value={quote.id} />
                      <button className="text-xs text-red-600 underline" aria-label={`Remove ${i.description}`}>
                        Remove
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={addQuoteItem} className="grid grid-cols-6 gap-2">
              <input type="hidden" name="quoteId" value={quote.id} />
              <input
                name="description"
                required
                placeholder="Description"
                aria-label="Description"
                className={`${inputClass} col-span-6`}
              />
              <input
                name="quantity"
                type="number"
                min="1"
                defaultValue="1"
                aria-label="Quantity"
                className={`${inputClass} col-span-2`}
              />
              <input
                name="price"
                type="number"
                min="0"
                step="0.01"
                placeholder="Price"
                aria-label="Price in USD"
                className={`${inputClass} col-span-2`}
              />
              <select name="tier" aria-label="Package" className={`${inputClass} col-span-4`}>
                <option value="">In every package</option>
                <option value="good">Good only</option>
                <option value="better">Better only</option>
                <option value="best">Best only</option>
              </select>
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <input type="checkbox" name="optional" className="h-4 w-4" /> Optional
              </label>
              <button className={`${primaryButton} col-span-6`}>Add item</button>
            </form>
          </Card>
        </div>
      )}

      {editable && <AiDraft quoteId={quote.id} />}

      <div>
        <p className="mb-2 text-sm text-neutral-600 dark:text-neutral-400">
          This is what the customer sees:
        </p>
        <QuoteView
          company={{
            name: company.name as string,
            logoUrl: (company.logo_url as string | null) ?? null,
            brandColor: company.brand_color as string,
            phone: (company.phone as string | null) ?? null,
            email: (company.email as string | null) ?? null,
          }}
          quote={{
            id: quote.id,
            number: quote.number,
            title: quote.title,
            intro: quote.intro,
            terms: quote.terms,
            taxBps: quote.tax_bps,
            depositPercent: quote.deposit_percent,
          chosenTier: quote.chosen_tier,
            status: quote.status,
            validUntil: quote.valid_until,
            signatureName: quote.signature_name,
            respondedAt: quote.responded_at,
            customerMessage: quote.customer_message,
          }}
          customer={{
            name: quote.customers?.name ?? "",
            address: quote.locations?.address ?? null,
          }}
          items={items}
        />
      </div>
    </>
  );
}
