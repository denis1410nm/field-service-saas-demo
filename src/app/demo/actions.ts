"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/redirect";
import { DEMO_ROLES, demoEnabled } from "@/lib/demo";

/** Signs a visitor in as one of the shared demo users. Credentials stay on the server. */
export async function signInAsDemo(formData: FormData) {
  const parsed = z
    .object({ role: z.enum(["owner", "technician", "customer"]) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success || !demoEnabled()) redirect("/login");

  const cfg = DEMO_ROLES[parsed.data.role];
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: process.env[cfg.email]!,
    password: process.env[cfg.password]!,
  });
  if (error) redirect("/login");

  // Restore sample data if it is older than 10 minutes (throttled in the database).
  await supabase.rpc("reset_demo", { p_force: false });
  redirect(cfg.to);
}

/** Banner button: restore the sample data right now. The database checks demo membership. */
export async function resetDemo(formData: FormData) {
  const supabase = await createClient();
  await supabase.rpc("reset_demo", { p_force: true });
  redirect(safeNext(formData.get("to"), "/dashboard"));
}
