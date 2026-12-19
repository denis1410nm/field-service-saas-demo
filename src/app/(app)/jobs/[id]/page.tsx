import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatDateTime, STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { Card, inputClass, primaryButton } from "@/components/ui";
import { updateJob } from "../actions";
import { addNote, recordStep, toggleChecklist, uploadPhoto } from "./actions";
import { createInvoiceFromJob } from "../../invoices/actions";

type JobDetail = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  scheduled_at: string | null;
  assigned_to: string | null;
  checklist_state: { label: string; done: boolean }[];
  customers: { name: string; phone: string | null; email: string | null } | null;
  locations: { id: string; address: string } | null;
};
type Step = { kind: string; at: string };
type Note = {
  id: string;
  body: string;
  created_at: string;
  author_profile: { full_name: string | null } | null;
};
type Photo = { id: string; storage_path: string };

const STEPS = [
  { kind: "on_the_way", label: "On my way" },
  { kind: "arrived", label: "Arrived" },
  { kind: "started", label: "Start work" },
  { kind: "finished", label: "Finish job" },
] as const;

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
      "id, title, description, status, scheduled_at, assigned_to, checklist_state, customers(name, phone, email), locations(id, address)",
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

  const [people, stepsRes, notesRes, photosRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role"),
    supabase.from("job_steps").select("kind, at").eq("job_id", id),
    supabase
      .from("job_notes")
      .select(
        "id, body, created_at, author_profile:profiles!job_notes_author_fkey(full_name)",
      )
      .eq("job_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("job_photos").select("id, storage_path").eq("job_id", id),
  ]);

  const steps = (stepsRes.data ?? []) as Step[];
  const stepAt = new Map(steps.map((s) => [s.kind, s.at]));
  const nextStep = STEPS.find((s) => !stepAt.has(s.kind));
  const notes = (notesRes.data ?? []) as unknown as Note[];
  const photos = (photosRes.data ?? []) as Photo[];

  // Private bucket: show photos through short-lived signed URLs.
  const signed = photos.length
    ? await supabase.storage
        .from("job-photos")
        .createSignedUrls(
          photos.map((p) => p.storage_path),
          3600,
        )
    : { data: [] };
  const existingInvoice = isStaff(role)
    ? (
        await supabase
          .from("invoices")
          .select("id")
          .eq("job_id", id)
          .maybeSingle()
      ).data
    : null;

  const photoUrls = (signed.data ?? [])
    .map((s) => s.signedUrl)
    .filter((u): u is string => Boolean(u));

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link href="/jobs" className="text-sm text-neutral-600 underline">
            ← All jobs
          </Link>
          <h1 className="mt-1 text-2xl font-semibold">{job.title}</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            {formatDateTime(job.scheduled_at)}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[job.status]}`}
        >
          {STATUS_LABEL[job.status]}
        </span>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-medium">Customer</h2>
          <p>{job.customers?.name}</p>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            {[job.customers?.phone, job.customers?.email]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-2">{job.locations?.address}</p>
          {accessNotes && (
            <p className="mt-1 text-sm">
              <span className="font-medium">Access:</span> {accessNotes}
            </p>
          )}
          {job.description && <p className="mt-3 text-sm">{job.description}</p>}
        </Card>

        <Card>
          <h2 className="mb-3 font-medium">Visit progress</h2>
          <ol className="mb-3 space-y-1 text-sm">
            {STEPS.map((s) => (
              <li key={s.kind}>
                {stepAt.has(s.kind) ? "✓" : "○"} {s.label}
                {stepAt.has(s.kind) && (
                  <span className="text-neutral-500">
                    {" "}
                    · {formatDateTime(stepAt.get(s.kind)!)}
                  </span>
                )}
              </li>
            ))}
          </ol>
          {nextStep && job.status !== "cancelled" && (
            <form action={recordStep}>
              <input type="hidden" name="jobId" value={job.id} />
              <input type="hidden" name="kind" value={nextStep.kind} />
              <button className={primaryButton}>{nextStep.label}</button>
            </form>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 font-medium">Checklist</h2>
        {job.checklist_state.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            No checklist for this job.
          </p>
        ) : (
          <ul className="space-y-1">
            {job.checklist_state.map((c, i) => (
              <li key={i}>
                <form action={toggleChecklist}>
                  <input type="hidden" name="jobId" value={job.id} />
                  <input type="hidden" name="index" value={i} />
                  <button className="flex items-center gap-2 text-left text-sm">
                    <span aria-hidden>{c.done ? "☑" : "☐"}</span>
                    <span className={c.done ? "line-through opacity-60" : ""}>
                      {c.label}
                    </span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-medium">Notes</h2>
          <form action={addNote} className="mb-4 flex gap-2">
            <input type="hidden" name="jobId" value={job.id} />
            <input
              name="body"
              required
              placeholder="Add a note"
              className={`${inputClass} flex-1`}
            />
            <button className={primaryButton}>Add</button>
          </form>
          {notes.length === 0 ? (
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              No notes yet.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {notes.map((n) => (
                <li key={n.id}>
                  <p>{n.body}</p>
                  <p className="text-xs text-neutral-500">
                    {n.author_profile?.full_name ?? "Unknown"} ·{" "}
                    {formatDateTime(n.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 font-medium">Photos</h2>
          <form action={uploadPhoto} className="mb-4 flex flex-wrap gap-2">
            <input type="hidden" name="jobId" value={job.id} />
            <input
              name="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              required
              className="text-sm"
            />
            <button className={primaryButton}>Upload</button>
          </form>
          {photoUrls.length === 0 ? (
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              No photos yet.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {photoUrls.map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={url}
                  alt="Job photo"
                  className="aspect-square w-full rounded-lg object-cover"
                />
              ))}
            </div>
          )}
        </Card>
      </div>

      {isStaff(role) && (
        <Card>
          <h2 className="mb-3 font-medium">Manage</h2>
          {/* key remounts the form so defaults follow the saved values */}
          <form
            key={`${job.status}-${job.assigned_to}`}
            action={updateJob}
            className="flex flex-wrap items-end gap-3"
          >
            <input type="hidden" name="jobId" value={job.id} />
            <label className="flex flex-col gap-1 text-sm">
              Status
              <select
                name="status"
                defaultValue={job.status}
                className={inputClass}
              >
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
            <button className={primaryButton}>Save</button>
          </form>
          <div className="mt-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
            {existingInvoice ? (
              <Link
                href={`/invoices/${existingInvoice.id}`}
                className="text-sm underline"
              >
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
    </>
  );
}
