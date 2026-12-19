import { Mail, Phone } from "lucide-react";
import { getPortalSession } from "@/lib/portal";
import { Card } from "@/components/ui";

export default async function ContactPage() {
  const { company } = await getPortalSession();
  return (
    <>
      <h1 className="text-2xl font-semibold">Contact {company.name}</h1>
      <Card className="flex flex-col gap-4">
        {company.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={company.logoUrl} alt={company.name} className="max-h-16 w-auto self-start object-contain" />
        )}
        {company.phone ? (
          <a
            href={`tel:${company.phone.replace(/[^\d+]/g, "")}`}
            className="flex min-h-12 items-center gap-3 rounded-xl border border-neutral-300 px-4 py-3 font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            <Phone className="h-5 w-5" aria-hidden /> {company.phone}
          </a>
        ) : null}
        {company.email ? (
          <a
            href={`mailto:${company.email}`}
            className="flex min-h-12 items-center gap-3 rounded-xl border border-neutral-300 px-4 py-3 font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            <Mail className="h-5 w-5" aria-hidden /> {company.email}
          </a>
        ) : null}
        {!company.phone && !company.email && (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Contact details have not been added yet. Use the Requests tab to reach us.
          </p>
        )}
      </Card>
    </>
  );
}
