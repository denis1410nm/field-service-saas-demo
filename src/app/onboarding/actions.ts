"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  company: z.string().trim().min(2, "Company name is too short.").max(120),
  fullName: z.string().trim().min(2, "Enter your name.").max(120),
});

export type OnboardingState = { error?: string };

export async function createCompany(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_company", {
    p_name: parsed.data.company,
    p_full_name: parsed.data.fullName,
  });
  if (error) return { error: "Could not create the company. Try again." };

  redirect("/dashboard");
}
