"use client";

import { useActionState } from "react";
import { createPlan } from "./actions";
import { Field, inputClass, primaryButton } from "@/components/ui";
import type { FormState } from "../jobs/actions";

type Option = { id: string; label: string };

export function NewPlanForm({
  locations,
  services,
  people,
}: {
  locations: Option[];
  services: Option[];
  people: Option[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createPlan, {});
  const options = (list: Option[]) =>
    list.map((o) => (
      <option key={o.id} value={o.id}>
        {o.label}
      </option>
    ));
  return (
    <form action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Plan name">
        <input name="name" required placeholder="Comfort plan" className={inputClass} />
      </Field>
      <Field label="Customer address">
        <select name="locationId" required className={inputClass}>
          <option value="">Choose…</option>
          {options(locations)}
        </select>
      </Field>
      <Field label="Service (brings its checklist)">
        <select name="serviceId" className={inputClass}>
          <option value="">None</option>
          {options(services)}
        </select>
      </Field>
      <Field label="Technician">
        <select name="assignedTo" className={inputClass}>
          <option value="">Unassigned</option>
          {options(people)}
        </select>
      </Field>
      <div className="flex gap-3">
        <Field label="Repeat every">
          <input name="everyCount" type="number" min="1" max="24" defaultValue="6" className={`${inputClass} w-24`} />
        </Field>
        <Field label="Unit">
          <select name="everyUnit" defaultValue="month" className={inputClass}>
            <option value="week">weeks</option>
            <option value="month">months</option>
          </select>
        </Field>
      </div>
      <Field label="Price per visit ($)">
        <input name="price" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
      </Field>
      <Field label="First visit">
        <input name="nextDate" type="date" required className={inputClass} />
      </Field>
      <div className="flex gap-3">
        <Field label="Time">
          <input name="visitTime" type="time" defaultValue="09:00" className={inputClass} />
        </Field>
        <Field label="Minutes">
          <input
            name="durationMinutes"
            type="number"
            min="15"
            step="15"
            defaultValue="60"
            className={`${inputClass} w-24`}
          />
        </Field>
      </div>
      <div className="col-span-full flex items-center gap-3">
        <button disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Create plan"}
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
