"use client";

import { useActionState } from "react";
import { createQuote, type QuoteFormState } from "../actions";
import { Field, inputClass, primaryButton } from "@/components/ui";

type Option = { id: string; label: string };

export function NewQuoteForm({
  locations,
  defaults,
}: {
  locations: Option[];
  defaults: { requestId: string; locationId: string; title: string; intro: string };
}) {
  const [state, action, pending] = useActionState<QuoteFormState, FormData>(createQuote, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-4">
      <input type="hidden" name="requestId" value={defaults.requestId} />
      <Field label="Customer address">
        <select name="locationId" required defaultValue={defaults.locationId} className={inputClass}>
          <option value="">Choose…</option>
          {locations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Title">
        <input
          name="title"
          required
          defaultValue={defaults.title}
          placeholder="Furnace replacement"
          className={inputClass}
        />
      </Field>
      <Field label="Introduction (shown to the customer)">
        <textarea name="intro" rows={3} defaultValue={defaults.intro} className={inputClass} />
      </Field>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={primaryButton}>
          {pending ? "Creating…" : "Create quote"}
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
