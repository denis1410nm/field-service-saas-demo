import { createClient } from "@/lib/supabase/server";
import { resetDemo } from "@/app/demo/actions";

/** Shown only to the shared demo accounts. */
export async function DemoBanner({ returnTo }: { returnTo: string }) {
  const supabase = await createClient();
  const { data: isDemo } = await supabase.rpc("is_demo");
  if (!isDemo) return null;

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-900">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <p>
          <strong>Demo.</strong> Sample data, Stripe test mode. Nothing here is real.
        </p>
        <form action={resetDemo}>
          <input type="hidden" name="to" value={returnTo} />
          <button className="rounded-md border border-amber-300 bg-white px-3 py-1">
            Reset sample data
          </button>
        </form>
      </div>
    </div>
  );
}
