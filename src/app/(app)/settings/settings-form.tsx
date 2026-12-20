"use client";

import { useActionState, useState } from "react";
import { saveSettings, type SettingsState } from "./actions";
import { BRAND_SWATCHES } from "@/lib/brand";
import { Field, inputClass, primaryButton } from "@/components/ui";

type Initial = {
  name: string;
  brandColor: string;
  phone: string;
  email: string;
  logoUrl: string | null;
};

export function SettingsForm({ initial }: { initial: Initial }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(
    saveSettings,
    {},
  );
  const [color, setColor] = useState(initial.brandColor);

  return (
    <form action={action} className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <Field label="Company name">
        <input name="name" required defaultValue={initial.name} className={inputClass} />
      </Field>
      <Field label="Phone (shown to customers)">
        <input name="phone" defaultValue={initial.phone} className={inputClass} />
      </Field>
      <Field label="Email (shown to customers)">
        <input name="email" type="email" defaultValue={initial.email} className={inputClass} />
      </Field>

      <div className="flex flex-col gap-1 text-sm">
        <span className="text-neutral-600 dark:text-neutral-400">Brand colour</span>
        <div className="flex flex-wrap items-center gap-2">
          {BRAND_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Use ${c}`}
              aria-pressed={color.toLowerCase() === c}
              onClick={() => setColor(c)}
              style={{ backgroundColor: c }}
              className={`h-9 w-9 rounded-full border-2 ${
                color.toLowerCase() === c ? "border-neutral-900 dark:border-white" : "border-transparent"
              }`}
            />
          ))}
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            aria-label="Custom colour"
            className="h-9 w-12 cursor-pointer rounded border border-neutral-300 bg-transparent"
          />
          <input type="hidden" name="brandColor" value={color} />
        </div>
      </div>

      <div className="flex flex-col gap-2 text-sm sm:col-span-2">
        <span className="text-neutral-600 dark:text-neutral-400">
          Logo (PNG, JPG or WebP, up to 1 MB). Shown in the menu, quotes and the customer portal.
        </span>
        <div className="flex flex-wrap items-center gap-4">
          {initial.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={initial.logoUrl}
              alt="Current logo"
              className="max-h-14 w-auto rounded border border-neutral-200 bg-white p-1"
            />
          )}
          <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" />
          {initial.logoUrl && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="removeLogo" /> Remove logo
            </label>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 sm:col-span-2">
        <button disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Save settings"}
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
