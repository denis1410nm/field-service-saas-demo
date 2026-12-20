"use client";

import { Time } from "@/components/time";
import { useActionState, useState } from "react";
import { formatMoney } from "@/lib/format";
import { brandStyle } from "@/lib/brand";
import {
  quoteTotals,
  tiersIn,
  QUOTE_STATUS_LABEL,
  QUOTE_STATUS_STYLE,
  TIER_LABEL,
  type QuoteItem,
  type Tier,
} from "@/lib/quotes";
import { inputClass } from "@/components/ui";
import { depositCents } from "@/lib/payments";

export type QuoteViewProps = {
  company: {
    name: string;
    logoUrl: string | null;
    brandColor: string;
    phone: string | null;
    email: string | null;
  };
  quote: {
    id: string;
    number: number;
    title: string;
    intro: string | null;
    terms: string | null;
    taxBps: number;
    depositPercent: number;
    chosenTier?: Tier | null;
    status: string;
    validUntil: string | null;
    signatureName: string | null;
    respondedAt: string | null;
    customerMessage: string | null;
  };
  customer: { name: string; address: string | null };
  items: QuoteItem[];
  /** When set, the customer can approve, ask for changes or decline. */
  respond?: (prev: { error?: string }, formData: FormData) => Promise<{ error?: string }>;
};

/** A quote as a document: logo, line items with optional extras, totals, signature. */
export function QuoteView({ company, quote, customer, items, respond }: QuoteViewProps) {
  const canRespond = Boolean(respond) && (quote.status === "sent" || quote.status === "changes_requested");
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(items.filter((i) => i.optional && i.selected).map((i) => i.id)),
  );
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(
    respond ?? (async () => ({})),
    {},
  );

  const packages = tiersIn(items);
  const [picked, setPicked] = useState<Tier | null>(null);
  const tier = picked ?? quote.chosenTier ?? packages[Math.min(1, packages.length - 1)] ?? null;

  const all = items.map((i) => ({
    ...i,
    // Required lines are always part of the total while the customer decides.
    selected: canRespond ? !i.optional || selected.has(i.id) : i.selected,
  }));
  const totals = quoteTotals(all, quote.taxBps, tier);
  const shown = all.filter((i) => !i.tier || i.tier === tier);

  return (
    <div
      style={brandStyle(company.brandColor)}
      className="overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-sm"
    >
      <div className="h-2 bg-brand" />
      <div className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {company.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={company.logoUrl} alt={company.name} className="max-h-14 w-auto object-contain" />
            ) : null}
            <div>
              <p className="text-lg font-semibold">{company.name}</p>
              <p className="text-sm text-neutral-600">
                {[company.phone, company.email].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-sm uppercase tracking-wide text-neutral-500">Quote</p>
            <p className="text-xl font-semibold">#{quote.number}</p>
            <span
              className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${QUOTE_STATUS_STYLE[quote.status]}`}
            >
              {QUOTE_STATUS_LABEL[quote.status]}
            </span>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-neutral-500">Prepared for</p>
            <p className="font-medium">{customer.name}</p>
            {customer.address && <p className="text-sm text-neutral-600">{customer.address}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-xs uppercase tracking-wide text-neutral-500">Valid until</p>
            <p className="font-medium">
              {quote.validUntil
                ? new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(`${quote.validUntil}T12:00:00`))
                : "Not set"}
            </p>
          </div>
        </div>

        <h2 className="mt-6 text-xl font-semibold">{quote.title}</h2>
        {quote.intro && <p className="mt-1 whitespace-pre-line text-neutral-700">{quote.intro}</p>}

        {packages.length > 0 && (
          <div role="radiogroup" aria-label="Package" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {packages.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={t === tier}
                onClick={() => setPicked(t)}
                className={`rounded-xl border-2 p-4 text-left ${t === tier ? "border-brand bg-neutral-50" : "border-neutral-200"}`}
              >
                <span className="block text-sm font-semibold">{TIER_LABEL[t]}</span>
                <span className="block text-xl font-semibold tabular-nums">
                  {formatMoney(quoteTotals(all, quote.taxBps, t).total)}
                </span>
                <span className="mt-1 block text-xs text-neutral-500">
                  {all.filter((i) => i.tier === t).map((i) => i.description).join(", ")}
                </span>
              </button>
            ))}
          </div>
        )}

        <table className="mt-6 w-full text-sm">
          <thead className="text-left text-neutral-500">
            <tr className="border-b border-neutral-200">
              <th className="pb-2 font-normal">Item</th>
              <th className="hidden pb-2 text-right font-normal sm:table-cell">Qty</th>
              <th className="hidden pb-2 text-right font-normal sm:table-cell">Price</th>
              <th className="pb-2 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => {
              const off = i.optional && !i.selected;
              return (
                <tr key={i.id} className="border-b border-neutral-100 align-top">
                  <td className="py-3 pr-3">
                    <div className="flex items-start gap-2">
                      {i.optional && (
                        <input
                          type="checkbox"
                          form="quote-response"
                          name="selected"
                          value={i.id}
                          checked={i.selected}
                          disabled={!canRespond}
                          onChange={(e) =>
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(i.id);
                              else next.delete(i.id);
                              return next;
                            })
                          }
                          aria-label={`Include ${i.description}`}
                          className="mt-0.5 h-5 w-5 accent-[var(--brand)]"
                        />
                      )}
                      <div className={off ? "text-neutral-400" : ""}>
                        <p className="font-medium">{i.description}</p>
                        <p className="text-xs tabular-nums text-neutral-500 sm:hidden">
                          {i.quantity} × {formatMoney(i.unit_price_cents)}
                        </p>
                        {i.optional && (
                          <p className="text-xs text-neutral-500">
                            Optional {canRespond ? "- tick to include" : i.selected ? "- included" : "- not included"}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className={`hidden py-3 pl-3 text-right sm:table-cell ${off ? "text-neutral-400" : ""}`}>{i.quantity}</td>
                  <td className={`hidden py-3 pl-3 text-right tabular-nums sm:table-cell ${off ? "text-neutral-400" : ""}`}>
                    {formatMoney(i.unit_price_cents)}
                  </td>
                  <td className={`py-3 pl-3 text-right tabular-nums ${off ? "text-neutral-400 line-through" : ""}`}>
                    {formatMoney(i.quantity * i.unit_price_cents)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <dl className="mt-4 ml-auto w-full max-w-xs space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-neutral-600">Subtotal</dt>
            <dd className="tabular-nums">{formatMoney(totals.subtotal)}</dd>
          </div>
          {quote.taxBps > 0 && (
            <div className="flex justify-between">
              <dt className="text-neutral-600">Tax ({(quote.taxBps / 100).toFixed(2)}%)</dt>
              <dd className="tabular-nums">{formatMoney(totals.tax)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-neutral-300 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatMoney(totals.total)}</dd>
          </div>
          {quote.depositPercent > 0 && (
            <div className="flex justify-between text-neutral-600">
              <dt>Deposit on approval ({quote.depositPercent}%)</dt>
              <dd className="tabular-nums">{formatMoney(depositCents(totals.total, quote.depositPercent))}</dd>
            </div>
          )}
        </dl>

        {quote.terms && <p className="mt-6 whitespace-pre-line text-xs text-neutral-500">{quote.terms}</p>}

        {quote.status === "approved" && quote.signatureName && (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <p className="text-xs uppercase tracking-wide">Approved</p>
            <p className="font-serif text-2xl italic">{quote.signatureName}</p>
            <p className="text-xs">{quote.respondedAt ? <Time value={quote.respondedAt} /> : ""}</p>
          </div>
        )}
        {quote.status === "changes_requested" && quote.customerMessage && (
          <p className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <span className="font-semibold">Customer message:</span> {quote.customerMessage}
          </p>
        )}
        {quote.status === "declined" && (
          <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            This quote was declined{quote.customerMessage ? `: ${quote.customerMessage}` : "."}
          </p>
        )}

        {canRespond && (
          <form id="quote-response" action={action} className="mt-8 border-t border-neutral-200 pt-6">
            <input type="hidden" name="quoteId" value={quote.id} />
            <input type="hidden" name="tier" value={packages.length ? (tier ?? "") : ""} />
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-neutral-600">Type your full name to sign and approve</span>
              <input name="signature" autoComplete="name" className={`${inputClass} font-serif text-lg italic`} />
            </label>
            <label className="mt-3 flex flex-col gap-1 text-sm">
              <span className="text-neutral-600">Message (needed if you ask for changes)</span>
              <textarea name="message" rows={2} className={inputClass} />
            </label>
            {state.error && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {state.error}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                name="action"
                value="approve"
                disabled={pending}
                className="min-h-11 rounded-xl bg-brand px-6 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                Approve {formatMoney(totals.total)}
              </button>
              <button
                name="action"
                value="changes"
                disabled={pending}
                className="min-h-11 rounded-xl border border-neutral-300 px-5 py-2.5 font-medium hover:bg-neutral-50 disabled:opacity-60"
              >
                Request changes
              </button>
              <button
                name="action"
                value="decline"
                disabled={pending}
                className="min-h-11 rounded-xl px-4 py-2.5 text-sm text-neutral-600 underline disabled:opacity-60"
              >
                Decline
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
