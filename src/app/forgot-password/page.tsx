"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useActionState } from "react";
import { AuthCard } from "@/components/auth-card";
import { inputClass, primaryButton } from "@/components/ui";
import { requestReset } from "./actions";
import type { AuthState } from "../login/actions";

function Expired() {
  return useSearchParams().get("expired") ? (
    <p role="alert" className="text-sm text-red-600">
      That link has expired or was opened on another device. Ask for a new one.
    </p>
  ) : null;
}

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState<AuthState, FormData>(requestReset, {});
  return (
    <AuthCard title="Reset your password">
      <Suspense>
        <Expired />
      </Suspense>
      <form action={action} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input name="email" type="email" autoComplete="email" required className={inputClass} />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
        {state.message && (
          <p role="status" className="text-sm text-brand">
            {state.message}
          </p>
        )}
        <button disabled={pending} className={primaryButton}>
          {pending ? "Sending…" : "Send reset link"}
        </button>
      </form>
      <Link href="/login" className="text-sm text-neutral-600 underline">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
