import { Time } from "@/components/time";
import { addPart, removePart } from "../part-actions";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  Circle,
  Clock,
  Mail,
  MapPin,
  MessageSquare,
  Navigation,
  NotebookPen,
  Phone,
  Play,
  StickyNote,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney, STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { searchUrl } from "@/lib/maps";
import { Avatar } from "@/components/avatar";
import { Card, inputClass, primaryButton } from "@/components/ui";
import { updateJob } from "../actions";
import type { FormField } from "@/lib/forms";
import { addNote, recordStep, saveJobForm, saveSignature, toggleChecklist, uploadPhoto } from "./actions";
import { SignaturePad } from "@/components/signature-pad";
import { createInvoiceFromJob } from "../../invoices/actions";

type JobDetail = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  scheduled_at: string | null;
  duration_minutes: number;
  assigned_to: string | null;
  equipment_id: string | null;
  checklist_state: { label: string; done: boolean }[];
  customers: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    tags: string[];
  } | null;
  locations: { id: string; address: string } | null;
  assignee: { full_name: string | null } | null;
};
type Step = { kind: string; at: string; by_profile: { full_name: string | null } | null };
type Note = {
  id: string;
  body: string;
  created_at: string;
  author: string | null;
  author_profile: { full_name: string | null } | null;
};
type Photo = {
  id: string;
  storage_path: string;
  kind: string;
  created_at: string;
  uploader: { full_name: string | null } | null;
};
type Part = {
  id: string;
  quantity: number;
  unit_price_cents: number;
  parts: { name: string } | null;
};

const STEPS: { kind: string; label: string; Icon: LucideIcon }[] = [
  { kind: "on_the_way", label: "On my way", Icon: Truck },
  { kind: "arrived", label: "Arrived", Icon: MapPin },
  { kind: "started", label: "Start work", Icon: Play },
  { kind: "finished", label: "Finish job", Icon: CheckCircle2 },
];
const PIPELINE = ["new", "scheduled", "in_progress", "completed"] as const;

const durationLabel = (m: number) =>
  m % 60 === 0 ? `${m / 60} h` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;

export default async function JobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, role } = await getSession();

  const { data } = await supabase
    .from("jobs")
    .select(
      "id, title, description, status, scheduled_at, duration_minutes, assigned_to, equipment_id, checklist_state, customers(id, name, phone, email, tags), locations(id, address), assignee:profiles!jobs_assigned_to_fkey(full_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const job = data as unknown as JobDetail;

  // Gate codes live in their own table; RLS only returns them to staff or to
  // the assigned technician while the job is scheduled or in progress.
  const accessRes = job.locations
    ? await supabase
        .from("location_access")
        .select("notes")
        .eq("location_id", job.locations.id)
        .maybeSingle()
    : { data: null };
  const accessNotes = (accessRes.data?.notes as string | undefined) ?? null;

  const [people, stepsRes, notesRes, photosRes, partsRes, partList, signatureRes, formsRes, equipmentRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role"),
    supabase
      .from("job_steps")
      .select("kind, at, by_profile:profiles!job_steps_by_user_fkey(full_name)")
      .eq("job_id", id),
    supabase
      .from("job_notes")
      .select(
        "id, body, created_at, author, author_profile:profiles!job_notes_author_fkey(full_name)",
      )
      .eq("job_id", id),
    supabase
      .from("job_photos")
      .select(
        "id, kind, storage_path, created_at, uploader:profiles!job_photos_uploaded_by_fkey(full_name)",
      )
      .eq("job_id", id),
    supabase
      .from("job_parts")
      .select("id, quantity, unit_price_cents, parts(name)")
      .eq("job_id", id),
    supabase.from("parts").select("id, name, stock").order("name"),
    supabase.from("job_signatures").select("signer_name, signed_at").eq("job_id", id).maybeSingle(),
    supabase.from("job_forms").select("id, name, fields, answers, completed_at").eq("job_id", id),
    supabase.from("equipment").select("id, kind, brand, model, serial, warranty_until").eq("customer_id", data.customers ? (data.customers as unknown as { id: string }).id : ""),
  ]);

  const units = equipmentRes.data ?? [];
  const unit = units.find((e) => e.id === job.equipment_id);
  const unitLabel = (e: { kind: string; brand: string | null; model: string | null }) =>
    [e.kind, e.brand, e.model].filter(Boolean).join(" · ");
  const steps = (stepsRes.data ?? []) as unknown as Step[];
  const stepAt = new Map(steps.map((s) => [s.kind, s.at]));
  const nextStep = STEPS.find((s) => !stepAt.has(s.kind));
  const formsMissing = (formsRes.data ?? []).some((f) => !f.completed_at);
  const notes = (notesRes.data ?? []) as unknown as Note[];
  const photos = (photosRes.data ?? []) as unknown as Photo[];
  const parts = (partsRes.data ?? []) as unknown as Part[];

  // Private bucket: show photos through short-lived signed URLs.
  const signed = photos.length
    ? await supabase.storage
        .from("job-photos")
        .createSignedUrls(
          photos.map((p) => p.storage_path),
          3600,
        )
    : { data: [] };
  const photoUrls = (signed.data ?? [])
    .map((s) => s.signedUrl)
    .filter((u): u is string => Boolean(u));

  const existingInvoice = isStaff(role)
    ? (
        await supabase
          .from("invoices")
          .select("id")
          .eq("job_id", id)
          .maybeSingle()
      ).data
    : null;

  // One timeline: visit steps, notes and photos, newest first.
  const timeline = [
    ...steps.map((s) => ({
      key: `s-${s.kind}`,
      at: s.at,
      Icon: STEPS.find((x) => x.kind === s.kind)?.Icon ?? Circle,
      text: STEPS.find((x) => x.kind === s.kind)?.label ?? s.kind,
      by: s.by_profile?.full_name ?? null,
      body: null as string | null,
    })),
    ...notes.map((n) => ({
      key: `n-${n.id}`,
      at: n.created_at,
      Icon: StickyNote,
      text: "Note",
      by: n.author_profile?.full_name ?? null,
      body: n.body,
    })),
    ...photos.map((p) => ({
      key: `p-${p.id}`,
      at: p.created_at,
      Icon: Camera,
      text: "Photo added",
      by: p.uploader?.full_name ?? null,
      body: null as string | null,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const done = job.checklist_state.filter((c) => c.done).length;
  const total = job.checklist_state.length;
  const stageIndex = PIPELINE.indexOf(job.status as (typeof PIPELINE)[number]);
  const customer = job.customers;
  const phoneDigits = customer?.phone?.replace(/[^\d+]/g, "") ?? "";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/jobs" className="text-sm text-neutral-600 underline">
            ← All jobs
          </Link>
          <h1 className="mt-1 text-2xl font-semibold">{job.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-600 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" aria-hidden />
              <Time value={job.scheduled_at} /> · {durationLabel(job.duration_minutes)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Avatar id={job.assigned_to} name={job.assignee?.full_name} size="sm" />
              {job.assignee?.full_name ?? "Unassigned"}
            </span>
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_STYLE[job.status]}`}
        >
          {STATUS_LABEL[job.status]}
        </span>
      </div>

      {job.status !== "cancelled" && (
        <ol aria-label="Progress" className="grid grid-cols-4 gap-2">
          {PIPELINE.map((st, i) => (
            <li key={st}>
              <div
                className={`h-1.5 rounded-full ${i <= stageIndex ? "bg-brand" : "bg-neutral-200 dark:bg-neutral-800"}`}
              />
              <p
                className={`mt-1 text-xs ${i === stageIndex ? "font-semibold" : "text-neutral-500"}`}
              >
                {STATUS_LABEL[st]}
              </p>
            </li>
          ))}
        </ol>
      )}

      {job.description && (
        <div
          role="note"
          className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
        >
          <NotebookPen className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide">Note for the technician</p>
            <p className="mt-0.5">{job.description}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <h2 className="mb-3 font-medium">Visit progress</h2>
            <ol className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {STEPS.map((s) => {
                const at = stepAt.get(s.kind);
                return (
                  <li
                    key={s.kind}
                    className={`rounded-lg border p-3 text-sm ${
                      at
                        ? "border-brand bg-brand-soft"
                        : "border-neutral-200 dark:border-neutral-800"
                    }`}
                  >
                    <s.Icon className={`h-5 w-5 ${at ? "text-brand" : "text-neutral-400"}`} aria-hidden />
                    <p className="mt-1 font-medium">{s.label}</p>
                    <p className="text-xs text-neutral-500">{at ? <Time value={at} /> : "Waiting"}</p>
                  </li>
                );
              })}
            </ol>
            {nextStep?.kind === "finished" && formsMissing && (
              <p className="mb-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
                Fill in the required form fields below before finishing.
              </p>
            )}
            {nextStep && job.status !== "cancelled" && !(nextStep.kind === "finished" && formsMissing) && (
              <form action={recordStep} data-offline="step" data-steps={JSON.stringify(STEPS.map((s) => [s.kind, s.label]))}>
                <input type="hidden" name="jobId" value={job.id} />
                <input type="hidden" name="kind" value={nextStep.kind} />
                <button className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-base font-semibold text-white hover:bg-brand-dark sm:w-auto">
                  <nextStep.Icon className="h-5 w-5" aria-hidden />
                  {nextStep.label}
                </button>
              </form>
            )}
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-medium">Checklist</h2>
              {total > 0 && (
                <span className="text-sm text-neutral-500">
                  {done} of {total}
                </span>
              )}
            </div>
            {total > 0 && (
              <div className="mb-3 h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                <div className="h-full bg-brand" style={{ width: `${(done / total) * 100}%` }} />
              </div>
            )}
            {total === 0 ? (
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                No checklist for this job.
              </p>
            ) : (
              <ul className="space-y-1">
                {job.checklist_state.map((c, i) => (
                  <li key={i}>
                    <form action={toggleChecklist} data-offline="check">
                      <input type="hidden" name="jobId" value={job.id} />
                      <input type="hidden" name="index" value={i} />
                      <input type="hidden" name="done" value={String(!c.done)} />
                      <button className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-neutral-50 dark:hover:bg-neutral-900">
                        {c.done ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-brand" aria-hidden />
                        ) : (
                          <Circle className="h-5 w-5 shrink-0 text-neutral-400" aria-hidden />
                        )}
                        <span className={c.done ? "text-neutral-500 line-through" : ""}>
                          {c.label}
                        </span>
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 font-medium">Photos</h2>
            <form action={uploadPhoto} className="mb-4 flex flex-wrap gap-2">
              <input type="hidden" name="jobId" value={job.id} />
              <select name="kind" aria-label="Photo type" className={inputClass}>
                <option value="before">Before</option>
                <option value="after">After</option>
                <option value="other">Other</option>
              </select>
              <input
                name="photo"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                capture="environment"
                required
                className="text-sm"
              />
              <button className={primaryButton}>Upload</button>
            </form>
            {photoUrls.length === 0 ? (
              <p className="text-sm text-neutral-600 dark:text-neutral-400">No photos yet.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photoUrls.map((url, i) => (
                  <figure key={i}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`${photos[i]?.kind} photo`} className="aspect-square w-full rounded-lg object-cover" />
                    <figcaption className="text-center text-xs capitalize text-neutral-500">{photos[i]?.kind}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </Card>

          {unit && (
            <Card>
              <h2 className="mb-1 font-medium">Equipment</h2>
              <p className="text-sm">{unitLabel(unit)}</p>
              <p className="text-sm text-neutral-500">
                {[unit.serial && `Serial ${unit.serial}`, unit.warranty_until && `warranty until ${unit.warranty_until}`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </Card>
          )}

          {(formsRes.data ?? []).map((f) => {
            const answers = f.answers as Record<string, string>;
            return (
              <Card key={f.id}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="font-medium">{f.name}</h2>
                  <span className={`text-xs font-medium ${f.completed_at ? "text-emerald-700" : "text-amber-700"}`}>
                    {f.completed_at ? "Complete" : "Required fields missing"}
                  </span>
                </div>
                <form action={saveJobForm} className="flex flex-col gap-3 text-sm">
                  <input type="hidden" name="jobId" value={job.id} />
                  <input type="hidden" name="formId" value={f.id} />
                  {(f.fields as FormField[]).map((field, i) =>
                    field.type === "check" ? (
                      <label key={field.label} className="flex min-h-11 items-center gap-3">
                        <input type="checkbox" name={`f${i}`} value="true" defaultChecked={answers[i] === "true"} className="h-5 w-5 accent-[var(--brand)]" />
                        {field.label}
                        {field.required ? " *" : ""}
                      </label>
                    ) : (
                      <label key={field.label} className="flex flex-col gap-1">
                        {field.label}
                        {field.required ? " *" : ""}
                        {field.unit ? ` (${field.unit})` : ""}
                        <input
                          name={`f${i}`}
                          type={field.type === "number" ? "number" : "text"}
                          step="any"
                          defaultValue={answers[i] ?? ""}
                          className={`${inputClass} min-h-11`}
                        />
                      </label>
                    ),
                  )}
                  <button className={`${primaryButton} self-start`}>Save readings</button>
                </form>
              </Card>
            );
          })}

          <Card>
            <h2 className="mb-3 font-medium">Parts used</h2>
            {parts.length > 0 && (
              <ul className="mb-3 divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
                {parts.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      {p.quantity} × {p.parts?.name}
                    </span>
                    <span className="tabular-nums">{formatMoney(p.quantity * p.unit_price_cents)}</span>
                    <form action={removePart}>
                      <input type="hidden" name="jobId" value={job.id} />
                      <input type="hidden" name="itemId" value={p.id} />
                      <button className="text-xs text-red-600 underline" aria-label={`Remove ${p.parts?.name}`}>
                        Remove
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            {(partList.data ?? []).length > 0 ? (
              <form action={addPart} className="flex gap-2">
                <input type="hidden" name="jobId" value={job.id} />
                <select name="partId" required aria-label="Part" className={`${inputClass} min-h-11 min-w-0 flex-1`}>
                  {(partList.data ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.stock} left)
                    </option>
                  ))}
                </select>
                <input
                  name="quantity"
                  type="number"
                  min="1"
                  defaultValue="1"
                  aria-label="Quantity"
                  className={`${inputClass} w-20`}
                />
                <button className={primaryButton}>Add</button>
              </form>
            ) : (
              <p className="text-sm text-neutral-600">Add parts to the price book first.</p>
            )}
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-medium">Customer sign-off</h2>
              <Link href={`/jobs/${job.id}/report`} className="text-sm underline">
                Service report
              </Link>
            </div>
            {signatureRes.data ? (
              <p className="text-sm text-neutral-600">
                Signed by {signatureRes.data.signer_name} · <Time value={signatureRes.data.signed_at} />
              </p>
            ) : (
              <SignaturePad jobId={job.id} action={saveSignature} />
            )}
          </Card>

          <Card>
            <h2 className="mb-3 font-medium">Activity</h2>
            <form action={addNote} data-offline="note" className="mb-5 flex gap-2">
              <input type="hidden" name="jobId" value={job.id} />
              <input
                name="body"
                required
                placeholder="Add a note"
                className={`${inputClass} min-h-11 flex-1`}
              />
              <button className={primaryButton}>Add</button>
            </form>
            {timeline.length === 0 ? (
              <p className="text-sm text-neutral-600 dark:text-neutral-400">Nothing yet.</p>
            ) : (
              <ol className="relative ml-3 border-l border-neutral-200 dark:border-neutral-800">
                {timeline.map((e) => (
                  <li key={e.key} className="mb-5 ml-6 last:mb-0">
                    <span className="absolute -left-3 flex h-6 w-6 items-center justify-center rounded-full bg-neutral-100 ring-4 ring-white dark:bg-neutral-800 dark:ring-neutral-950">
                      <e.Icon className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-300" aria-hidden />
                    </span>
                    <p className="text-sm font-medium">{e.text}</p>
                    {e.body && <p className="text-sm">{e.body}</p>}
                    <p className="text-xs text-neutral-500">
                      {e.by ?? "Unknown"} · <Time value={e.at} />
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <div className="mb-3 flex items-center gap-3">
              <Avatar id={customer?.id} name={customer?.name} />
              <div className="min-w-0">
                <p className="truncate font-medium">{customer?.name}</p>
                {customer && customer.tags.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {customer.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              {phoneDigits ? (
                <>
                  <ContactButton href={`tel:${phoneDigits}`} label="Call" Icon={Phone} />
                  <ContactButton href={`sms:${phoneDigits}`} label="Text" Icon={MessageSquare} />
                </>
              ) : null}
              {customer?.email && (
                <ContactButton href={`mailto:${customer.email}`} label="Email" Icon={Mail} />
              )}
            </div>

            {job.locations && (
              <div className="mt-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <p className="flex items-start gap-2 text-sm">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" aria-hidden />
                  {job.locations.address}
                </p>
                <a
                  href={searchUrl(job.locations.address)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark"
                >
                  <Navigation className="h-5 w-5" aria-hidden /> Navigate
                </a>
              </div>
            )}

            {accessNotes && (
              <p className="mt-4 rounded-lg bg-neutral-100 p-3 text-sm dark:bg-neutral-900">
                <span className="font-semibold">Access:</span> {accessNotes}
              </p>
            )}
          </Card>

          {isStaff(role) && (
            <Card>
              <h2 className="mb-3 font-medium">Manage</h2>
              {/* key remounts the form so defaults follow the saved values */}
              <form
                key={`${job.status}-${job.assigned_to}-${job.duration_minutes}`}
                action={updateJob}
                className="flex flex-col gap-3"
              >
                <input type="hidden" name="jobId" value={job.id} />
                {units.length > 0 && (
                  <label className="flex flex-col gap-1 text-sm">
                    Equipment
                    <select name="equipmentId" defaultValue={job.equipment_id ?? ""} className={inputClass}>
                      <option value="">Not set</option>
                      {units.map((e) => (
                        <option key={e.id} value={e.id}>
                          {unitLabel(e)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="flex flex-col gap-1 text-sm">
                  Status
                  <select name="status" defaultValue={job.status} className={inputClass}>
                    {Object.entries(STATUS_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Assigned to
                  <select
                    name="assignedTo"
                    defaultValue={job.assigned_to ?? ""}
                    className={inputClass}
                  >
                    <option value="">Unassigned</option>
                    {(people.data ?? []).map((p) => (
                      <option key={p.id as string} value={p.id as string}>
                        {(p.full_name as string | null) ?? "Unnamed"} ({p.role})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Length
                  <select
                    name="durationMinutes"
                    defaultValue={job.duration_minutes}
                    className={inputClass}
                  >
                    {[30, 45, 60, 90, 120, 180, 240, 360, 480]
                      .concat([job.duration_minutes])
                      .filter((v, i, a) => a.indexOf(v) === i)
                      .sort((a, b) => a - b)
                      .map((m) => (
                        <option key={m} value={m}>
                          {durationLabel(m)}
                        </option>
                      ))}
                  </select>
                </label>
                <button className={primaryButton}>Save</button>
              </form>
              <div className="mt-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                {existingInvoice ? (
                  <Link href={`/invoices/${existingInvoice.id}`} className="text-sm underline">
                    View invoice
                  </Link>
                ) : (
                  <form action={createInvoiceFromJob}>
                    <input type="hidden" name="jobId" value={job.id} />
                    <button className="rounded-lg border border-neutral-300 px-4 py-2 text-sm">
                      Create invoice
                    </button>
                  </form>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function ContactButton({
  href,
  label,
  Icon,
}: {
  href: string;
  label: string;
  Icon: LucideIcon;
}) {
  return (
    <a
      href={href}
      className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-neutral-300 px-3 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
    >
      <Icon className="h-4 w-4" aria-hidden />
      {label}
    </a>
  );
}
