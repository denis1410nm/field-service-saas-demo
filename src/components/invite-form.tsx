"use client";

import { useActionState } from "react";
import { inputClass, primaryButton } from "@/components/ui";

type State = { error?: string; link?: string };

export function InviteLink({ link }: { link: string }) {
  return (
    <div className="mt-2 rounded-lg bg-neutral-100 p-3 text-sm dark:bg-neutral-900">
      <p className="mb-1 text-neutral-600 dark:text-neutral-400">
        Send this link. It works once and expires in 7 days.
      </p>
      <input
        readOnly
        value={link}
        onFocus={(e) => e.currentTarget.select()}
        className={`${inputClass} w-full font-mono text-xs`}
      />
    </div>
  );
}

export function StaffInviteForm({
  action,
}: {
  action: (prev: State, formData: FormData) => Promise<State>;
}) {
  const [state, formAction, pending] = useActionState(action, {} as State);
  return (
    <div>
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Role
          <select name="role" className={inputClass}>
            <option value="technician">Technician</option>
            <option value="dispatcher">Dispatcher</option>
          </select>
        </label>
        <button disabled={pending} className={primaryButton}>
          {pending ? "Creating…" : "Create invite link"}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {state.error}
        </p>
      )}
      {state.link && <InviteLink link={state.link} />}
    </div>
  );
}

export function CustomerInviteButton({
  action,
  customerId,
}: {
  action: (prev: State, formData: FormData) => Promise<State>;
  customerId: string;
}) {
  const [state, formAction, pending] = useActionState(action, {} as State);
  return (
    <div>
      <form action={formAction}>
        <input type="hidden" name="customerId" value={customerId} />
        <button
          disabled={pending}
          className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
        >
          {pending ? "…" : "Invite to portal"}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {state.error}
        </p>
      )}
      {state.link && <InviteLink link={state.link} />}
    </div>
  );
}
