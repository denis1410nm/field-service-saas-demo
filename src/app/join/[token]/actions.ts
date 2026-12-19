"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type JoinState = { error?: string };

export async function acceptInvite(
  _prev: JoinState,
  formData: FormData,
): Promise<JoinState> {
  const parsed = z
    .object({
      token: z.string().min(20).max(100),
      fullName: z.string().trim().min(2, "Enter your name.").max(120),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invite", {
    p_token: parsed.data.token,
    p_full_name: parsed.data.fullName,
  });
  if (error) {
    return {
      error: error.message.includes("already belongs")
        ? "This account already belongs to a company. Sign in with a different email."
        : "This invite is invalid, expired or already used.",
    };
  }

  redirect(data === "customer" ? "/portal" : "/dashboard");
}
