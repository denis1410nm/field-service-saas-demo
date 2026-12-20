import Link from "next/link";
import { JobReport } from "@/components/job-report";
import { getSession } from "@/lib/session";

export default async function StaffReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await getSession();
  return (
    <>
      <Link href={`/jobs/${id}`} className="text-sm text-neutral-600 underline print:hidden">← Back to the job</Link>
      <JobReport supabase={supabase} jobId={id} />
    </>
  );
}
