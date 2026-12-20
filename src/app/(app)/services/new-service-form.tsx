"use client";

import { useActionState, useEffect, useRef } from "react";
import { createService, type FormState } from "./actions";
import { Field, inputClass, primaryButton } from "@/components/ui";

export function NewServiceForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createService,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Service name">
        <input name="name" required className={inputClass} />
      </Field>
      <Field label="Default price (USD)">
        <input
          name="price"
          type="number"
          min="0"
          step="0.01"
          defaultValue="0"
          className={inputClass}
        />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Checklist (one step per line)">
          <textarea name="checklist" rows={4} className={inputClass} />
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Add service"}
        </button>
        {state.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
        {state.ok && <p className="text-sm text-brand">Saved.</p>}
      </div>
    </form>
  );
}
