"use client";

import { AuthCard } from "@/components/auth-card";
import { primaryButton } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <AuthCard title="Something went wrong">
      <p className="text-sm text-neutral-600">Your data is safe. Check your connection and try again.</p>
      <button type="button" onClick={reset} className={primaryButton}>
        Try again
      </button>
    </AuthCard>
  );
}
