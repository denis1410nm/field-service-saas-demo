import Link from "next/link";
import { JobReport } from "@/components/job-report";
import { getPortalSession } from "@/lib/portal";

export default async function PortalReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await getPortalSession();
  return (
    <>
      <Link href="/portal" className="text-sm text-neutral-600 underline print:hidden">← Your visits</Link>
      <JobReport supabase={supabase} jobId={id} />
    </>
  );
}
