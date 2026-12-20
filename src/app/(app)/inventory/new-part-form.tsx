"use client";

import { useActionState } from "react";
import { createPart } from "./actions";
import { Field, inputClass, primaryButton } from "@/components/ui";
import type { FormState } from "../jobs/actions";

export function NewPartForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createPart, {});
  return (
    <form action={action} className="grid grid-cols-2 gap-3 sm:grid-cols-6">
      <div className="col-span-2 sm:col-span-4">
        <Field label="Name">
          <input name="name" required className={inputClass} />
        </Field>
      </div>
      <div className="col-span-2">
        <Field label="SKU">
          <input name="sku" className={inputClass} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Price ($)">
          <input name="price" type="number" min="0" step="0.01" required className={`${inputClass} w-full`} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Your cost ($)">
          <input name="cost" type="number" min="0" step="0.01" defaultValue="0" className={`${inputClass} w-full`} />
        </Field>
      </div>
      <Field label="In stock">
        <input name="stock" type="number" min="0" defaultValue="0" className={`${inputClass} w-full`} />
      </Field>
      <Field label="Warn at">
        <input name="lowAt" type="number" min="0" defaultValue="0" className={`${inputClass} w-full`} />
      </Field>
      <div className="col-span-full flex items-center gap-3">
        <button disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Add part"}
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
