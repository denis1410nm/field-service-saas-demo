"use client";

import { useActionState } from "react";
import { createCompany, type OnboardingState } from "./actions";

const initial: OnboardingState = {};

export default function OnboardingPage() {
  const [state, action, pending] = useActionState(createCompany, initial);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">Set up your company</h1>
      <form action={action} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Company name
          <input
            name="company"
            required
            className="rounded-lg border border-neutral-300 bg-transparent px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Your name
          <input
            name="fullName"
            required
            className="rounded-lg border border-neutral-300 bg-transparent px-3 py-2"
          />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-emerald-700 px-4 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create company"}
        </button>
      </form>
    </main>
  );
}
