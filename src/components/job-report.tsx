import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { Time } from "@/components/time";

type Field = { label: string; type: string; unit?: string };

/**
 * What the customer gets after a visit: before and after photos, checklist,
 * readings and the signature. Row level security decides who may load it.
 */
export async function JobReport({ supabase, jobId }: { supabase: SupabaseClient; jobId: string }) {
  const { data: job } = await supabase
    .from("jobs")
    .select("id, title, status, scheduled_at, checklist_state, customers(name), locations(address)")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) notFound();

  const [photosRes, formsRes, signatureRes] = await Promise.all([
    supabase.from("job_photos").select("id, kind, storage_path").eq("job_id", jobId).order("created_at"),
    supabase.from("job_forms").select("id, name, fields, answers").eq("job_id", jobId),
    supabase.from("job_signatures").select("signer_name, image, signed_at").eq("job_id", jobId).maybeSingle(),
  ]);
  const photos = photosRes.data ?? [];
  const signed = photos.length
    ? await supabase.storage.from("job-photos").createSignedUrls(photos.map((p) => p.storage_path), 3600)
    : { data: [] };
  const url = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  const checklist = (job.checklist_state ?? []) as { label: string; done: boolean }[];
  const signature = signatureRes.data;
  const customer = job.customers as unknown as { name: string } | null;
  const location = job.locations as unknown as { address: string } | null;

  return (
    <article className="rounded-2xl border border-neutral-200 bg-white p-6 text-neutral-900 sm:p-8">
      <p className="text-sm uppercase tracking-wide text-neutral-500">Service report</p>
      <h1 className="text-2xl font-semibold">{job.title}</h1>
      <p className="text-sm text-neutral-600">
        <Time value={job.scheduled_at} /> · {customer?.name}
        {location?.address ? ` · ${location.address}` : ""}
      </p>

      {(["before", "after", "other"] as const).map((kind) => {
        const group = photos.filter((p) => p.kind === kind && url.get(p.storage_path));
        return group.length === 0 ? null : (
          <section key={kind} className="mt-6">
            <h2 className="mb-2 font-medium capitalize">{kind === "other" ? "Photos" : kind}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {group.map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.id} src={url.get(p.storage_path)!} alt={`${kind} photo`} className="aspect-square w-full rounded-lg object-cover" />
              ))}
            </div>
          </section>
        );
      })}

      {checklist.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 font-medium">Work done</h2>
          <ul className="text-sm">
            {checklist.map((c) => (
              <li key={c.label}>{c.done ? "✓" : "–"} {c.label}</li>
            ))}
          </ul>
        </section>
      )}

      {(formsRes.data ?? []).map((f) => (
        <section key={f.id} className="mt-6">
          <h2 className="mb-2 font-medium">{f.name}</h2>
          <dl className="text-sm">
            {(f.fields as Field[]).map((field, i) => {
              const value = (f.answers as Record<string, string>)[String(i)];
              return (
                <div key={field.label} className="flex justify-between gap-4 border-b border-neutral-100 py-1">
                  <dt>{field.label}</dt>
                  <dd className="text-right">
                    {field.type === "check" ? (value === "true" ? "Yes" : "No") : value ? `${value} ${field.unit ?? ""}` : "–"}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}

      {signature && (
        <section className="mt-6">
          <h2 className="mb-2 font-medium">Signed off</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={signature.image} alt="Customer signature" className="h-20 w-60 border-b border-neutral-400 object-contain" />
          <p className="text-sm text-neutral-600">{signature.signer_name} · <Time value={signature.signed_at} /></p>
        </section>
      )}
    </article>
  );
}
