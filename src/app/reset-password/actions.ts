"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { AuthState } from "../login/actions";

export async function updatePassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = z.string().min(8).max(72).safeParse(formData.get("password"));
  if (!password.success) return { error: "Password must be 8 to 72 characters." };
  if (password.data !== formData.get("repeat")) return { error: "The passwords do not match." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/forgot-password");

  // The demo accounts are shared by every visitor.
  const { data: isDemo } = await supabase.rpc("is_demo");
  if (isDemo) return { error: "Passwords cannot be changed in the public demo." };

  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return { error: "Could not change the password. Choose a different one." };
  redirect("/dashboard");
}
