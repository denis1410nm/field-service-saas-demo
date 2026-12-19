"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { newInviteToken } from "@/lib/invites";

export type InviteState = { error?: string; link?: string };

export async function createStaffInvite(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  const { supabase, companyId, userId, role } = await getSession();
  if (role !== "owner") return { error: "Only the owner can invite team members." };

  const parsed = z
    .object({ role: z.enum(["technician", "dispatcher"]) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Choose a role." };

  const { hash, link } = newInviteToken();
  const { error } = await supabase.from("invites").insert({
    company_id: companyId,
    kind: "staff",
    role: parsed.data.role,
    token_hash: hash,
    created_by: userId,
  });
  if (error) return { error: "Could not create the invite." };

  revalidatePath("/team");
  return { link };
}

export async function createCustomerInvite(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  const { supabase, companyId, userId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };

  const parsed = z
    .object({ customerId: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Unknown customer." };

  const { hash, link } = newInviteToken();
  const { error } = await supabase.from("invites").insert({
    company_id: companyId,
    kind: "customer",
    customer_id: parsed.data.customerId,
    token_hash: hash,
    created_by: userId,
  });
  if (error) return { error: "Could not create the invite." };

  return { link };
}
