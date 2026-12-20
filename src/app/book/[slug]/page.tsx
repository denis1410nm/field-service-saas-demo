import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { brandStyle } from "@/lib/brand";
import { BookingForm } from "./booking-form";

type BookingPage = {
  name: string;
  brand_color: string;
  logo_url: string | null;
  phone: string | null;
  services: { id: string; name: string }[];
};

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("booking_page", { p_slug: slug });
  if (!data) notFound();
  const company = data as BookingPage;

  return (
    <main style={brandStyle(company.brand_color)} className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-3 border-b-4 border-brand pb-4">
        {company.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={company.logo_url} alt="" className="max-h-12 w-auto object-contain" />
        )}
        <div>
          <h1 className="text-2xl font-semibold">Book a visit</h1>
          <p className="text-sm text-neutral-600">
            {company.name}
            {company.phone ? ` · ${company.phone}` : ""}
          </p>
        </div>
      </header>
      <BookingForm slug={slug} services={company.services} />
    </main>
  );
}
