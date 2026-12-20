import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/redirect";

// Where links in Supabase emails land. Handles both the default link (?code=)
// and a custom email template that sends ?token_hash=&type=recovery.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const supabase = await createClient();

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && params.get("type") === "recovery") {
    ok = !(await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash })).error;
  }

  const target = ok ? safeNext(params.get("next")) : "/forgot-password?expired=1";
  return NextResponse.redirect(new URL(target, request.url));
}
