"use client";

import { useActionState, useEffect, useRef } from "react";
import { createCustomer, type FormState } from "./actions";
import { Field, inputClass, primaryButton } from "@/components/ui";

export function NewCustomerForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createCustomer,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Name">
        <input name="name" required className={inputClass} />
      </Field>
      <Field label="Phone">
        <input name="phone" className={inputClass} />
      </Field>
      <Field label="Email">
        <input name="email" type="email" className={inputClass} />
      </Field>
      <Field label="Service address">
        <input name="address" required className={inputClass} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Tags (comma separated, e.g. Gold member, Pets)">
          <input name="tags" className={inputClass} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Access notes (gate code, pets, parking). Technician sees them only on an active job.">
          <input name="accessNotes" className={inputClass} />
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Add customer"}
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
