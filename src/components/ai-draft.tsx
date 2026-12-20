"use client";

import { useActionState } from "react";
import { Card, inputClass, primaryButton } from "@/components/ui";
import { draftWithAi, type AiState } from "@/app/(app)/quotes/ai-actions";

export function AiDraft({ quoteId }: { quoteId: string }) {
  const [state, action, pending] = useActionState<AiState, FormData>(draftWithAi, {});
  return (
    <Card>
      <h2 className="mb-1 font-medium">Draft lines with AI</h2>
      <p className="mb-3 text-sm text-neutral-600">Describe the job, add a photo if it helps. You review every line before sending.</p>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="quoteId" value={quoteId} />
        <textarea name="description" required minLength={10} rows={3} aria-label="Job description" placeholder="Furnace short cycles, filter clogged, igniter looks worn" className={inputClass} />
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" aria-label="Photo" className="text-sm" />
        <button disabled={pending} className={`${primaryButton} self-start`}>{pending ? "Drafting…" : "Draft lines"}</button>
        {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {state.message && <p role="status" className="text-sm text-emerald-700">{state.message}</p>}
      </form>
    </Card>
  );
}
