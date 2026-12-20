"use client";

import { useActionState, useState } from "react";
import { createJob, type FormState } from "../actions";
import { Field, inputClass, primaryButton } from "@/components/ui";

type Option = { id: string; label: string };

export function NewJobForm({
  locations,
  services,
  staff,
}: {
  locations: Option[];
  services: Option[];
  staff: Option[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createJob,
    {},
  );

  const [when, setWhen] = useState("");

  return (
    <form action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="Job title">
          <input
            name="title"
            required
            placeholder="AC not cooling"
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Customer address">
        <select name="locationId" required className={inputClass}>
          <option value="">Choose…</option>
          {locations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Service (fills the checklist)">
        <select name="serviceId" className={inputClass}>
          <option value="">None</option>
          {services.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Scheduled for">
        <input
          type="datetime-local"
          className={inputClass}
          onChange={(e) => setWhen(e.target.value)}
          value={when}
        />
        {/* Converted here: only the browser knows which time zone was meant. */}
        <input type="hidden" name="scheduledAt" value={when ? new Date(when).toISOString() : ""} />
      </Field>
      <Field label="Length">
        <select name="durationMinutes" defaultValue="60" className={inputClass}>
          {[30, 45, 60, 90, 120, 180, 240, 360, 480].map((m) => (
            <option key={m} value={m}>
              {m % 60 === 0 ? `${m / 60} h` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Assign to">
        <select name="assignedTo" className={inputClass}>
          <option value="">Unassigned</option>
          {staff.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Notes for the technician">
          <textarea name="description" rows={3} className={inputClass} />
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Creating…" : "Create job"}
        </button>
        {state.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
