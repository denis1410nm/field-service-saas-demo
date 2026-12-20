"use client";

import { useActionState, useEffect, useRef } from "react";
import { createRequest, type PortalState } from "../actions";
import { Field, inputClass, primaryButton } from "@/components/ui";

type Option = { id: string; label: string };

export function RequestForm({
  services,
  locations,
}: {
  services: Option[];
  locations: Option[];
}) {
  const [state, action, pending] = useActionState<PortalState, FormData>(createRequest, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);

  const today = new Date().toISOString().slice(0, 10);

  return (
    <form ref={ref} action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {services.length > 0 && (
        <Field label="What do you need?">
          <select name="serviceId" className={inputClass} defaultValue="">
            <option value="">Something else</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {locations.length > 1 ? (
        <Field label="Address">
          <select name="locationId" className={inputClass}>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <input type="hidden" name="locationId" value={locations[0]?.id ?? ""} />
      )}
      <div className="sm:col-span-2">
        <Field label="Describe the problem or the work">
          <textarea name="description" rows={3} required className={inputClass} />
        </Field>
      </div>
      <Field label="Preferred day">
        <input type="date" name="preferredDate" min={today} className={inputClass} />
      </Field>
      <Field label="Preferred time">
        <select name="preferredWindow" className={inputClass} defaultValue="any">
          <option value="any">Any time</option>
          <option value="morning">Morning</option>
          <option value="afternoon">Afternoon</option>
        </select>
      </Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button disabled={pending} className={primaryButton}>
          {pending ? "Sending…" : "Send request"}
        </button>
        {state.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
        {state.ok && <p className="text-sm text-brand">Request sent. We will get back to you.</p>}
      </div>
    </form>
  );
}
