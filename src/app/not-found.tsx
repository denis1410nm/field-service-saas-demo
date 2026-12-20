import Link from "next/link";
import { AuthCard } from "@/components/auth-card";
import { primaryButton } from "@/components/ui";

export default function NotFound() {
  return (
    <AuthCard title="Page not found">
      <p className="text-sm text-neutral-600">The link may be old, or you may not have access to it.</p>
      <Link href="/" className={`${primaryButton} text-center`}>
        Go to the start page
      </Link>
    </AuthCard>
  );
}
