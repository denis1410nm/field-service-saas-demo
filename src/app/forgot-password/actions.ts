"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { appUrl } from "@/lib/stripe";
import type { AuthState } from "../login/actions";

export async function requestReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = z.string().trim().email().safeParse(formData.get("email"));
  if (!email.success) return { error: "Enter a valid email." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${appUrl()}/auth/confirm?next=/reset-password`,
  });
  if (error?.status === 429) return { error: "Too many emails. Try again later." };

  // Same answer whether or not the account exists.
  return { message: "If that email has an account, a reset link is on its way. Open it on this device." };
}
