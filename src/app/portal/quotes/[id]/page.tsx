import Link from "next/link";
import { notFound } from "next/navigation";
import { getPortalSession } from "@/lib/portal";
import { QuoteView } from "@/components/quote-view";
import type { QuoteItem } from "@/lib/quotes";
import { respondToQuote } from "../../actions";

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
  customers: { name: string } | null;
  locations: { address: string } | null;
};

export default async function PortalQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, company } = await getPortalSession();

  const [quoteRes, itemsRes] = await Promise.all([
    supabase
      .from("quotes")
      .select(
        "id, number, title, intro, terms, tax_bps, deposit_percent, chosen_tier, status, valid_until, signature_name, responded_at, customer_message, customers(name), locations(address)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("quote_items")
      .select("id, description, quantity, unit_price_cents, optional, selected, tier")
      .eq("quote_id", id)
      .order("position"),
  ]);
  if (!quoteRes.data) notFound();
  const quote = quoteRes.data as unknown as QuoteRow;

  return (
    <>
      <Link href="/portal/quotes" className="text-sm text-neutral-600 underline">
        ← All quotes
      </Link>
      <QuoteView
        company={company}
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
        customer={{ name: quote.customers?.name ?? "", address: quote.locations?.address ?? null }}
        items={(itemsRes.data ?? []) as QuoteItem[]}
        respond={respondToQuote}
      />
    </>
  );
}
