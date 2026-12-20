"use client";

import { useActionState } from "react";
import { bookService, type BookingState } from "./actions";
import { Field, inputClass } from "@/components/ui";

export function BookingForm({ slug, services }: { slug: string; services: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<BookingState, FormData>(bookService, {});

  if (state.ok) {
    return (
      <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900">
        Thank you! We received your request and will contact you to confirm the time.
      </p>
    );
  }

  return (
    <form action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <input type="hidden" name="slug" value={slug} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <Field label="What do you need?">
        <select name="serviceId" className={inputClass}>
          <option value="">Something else</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Your name">
        <input name="name" required autoComplete="name" className={inputClass} />
      </Field>
      <Field label="Email">
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </Field>
      <Field label="Phone">
        <input name="phone" type="tel" autoComplete="tel" className={inputClass} />
      </Field>
      <div className="col-span-full">
        <Field label="Address">
          <input name="address" required autoComplete="street-address" className={inputClass} />
        </Field>
      </div>
      <div className="col-span-full">
        <Field label="Describe the problem or the work">
          <textarea name="description" required rows={3} className={inputClass} />
        </Field>
      </div>
      <Field label="Preferred day">
        <input name="date" type="date" className={inputClass} />
      </Field>
      <Field label="Preferred time">
        <select name="window" className={inputClass}>
          <option value="any">Any time</option>
          <option value="morning">Morning</option>
          <option value="afternoon">Afternoon</option>
        </select>
      </Field>
      {state.error && (
        <p role="alert" className="col-span-full text-sm text-red-600">
          {state.error}
        </p>
      )}
      <button
        disabled={pending}
        className="col-span-full min-h-12 rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
      >
        {pending ? "Sending…" : "Request a visit"}
      </button>
    </form>
  );
}
