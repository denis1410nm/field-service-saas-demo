import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

export function anonClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

const run = randomBytes(4).toString("hex");
let counter = 0;

/** Signs up a brand new user and returns a client authenticated as them. */
export async function newUser(label: string) {
  const client = anonClient();
  const email = `rls-${run}-${label}-${counter++}@example.com`;
  const password = `Pw-${randomBytes(9).toString("hex")}`;
  const { data, error } = await client.auth.signUp({ email, password });
  if (error || !data.session) {
    throw new Error(
      `signUp failed for ${label}: ${error?.message ?? "no session (is Confirm email off?)"}`,
    );
  }
  return { client, userId: data.user!.id };
}

export function newInviteToken() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    hash: createHash("sha256").update(token).digest("hex"),
  };
}

/** Throws with the database message if a query returned an error. */
export function ok<T>(res: { data: T | null; error: { message: string } | null }) {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
