"use client";

import { useActionState } from "react";
import { AuthCard } from "@/components/auth-card";
import { inputClass, primaryButton } from "@/components/ui";
import { updatePassword } from "./actions";
import type { AuthState } from "../login/actions";

export default function ResetPasswordPage() {
  const [state, action, pending] = useActionState<AuthState, FormData>(updatePassword, {});
  return (
    <AuthCard title="Choose a new password">
      <form action={action} className="flex flex-col gap-4">
        {[
          ["password", "New password"],
          ["repeat", "Repeat it"],
        ].map(([name, label]) => (
          <label key={name} className="flex flex-col gap-1 text-sm">
            {label}
            <input name={name} type="password" autoComplete="new-password" minLength={8} required className={inputClass} />
          </label>
        ))}
        {state.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
        <button disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Save password"}
        </button>
      </form>
    </AuthCard>
  );
}
