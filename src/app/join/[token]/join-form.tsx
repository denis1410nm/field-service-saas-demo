"use client";

import { useActionState } from "react";
import { acceptInvite, type JoinState } from "./actions";
import { Field, inputClass, primaryButton } from "@/components/ui";

export function JoinForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<JoinState, FormData>(
    acceptInvite,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <Field label="Your name">
        <input name="fullName" required className={inputClass} />
      </Field>
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <button disabled={pending} className={primaryButton}>
        {pending ? "Joining…" : "Accept invite"}
      </button>
    </form>
  );
}
