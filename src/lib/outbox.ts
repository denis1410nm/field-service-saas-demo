import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Delivers queued customer messages. Email goes through Resend and texts
 * through Twilio when their keys are set. Without keys, and always in the
 * public demo, a message is only marked as simulated.
 */
export async function deliverQueued(supabase: SupabaseClient) {
  const { data: isDemo } = await supabase.rpc("is_demo");

  // Claim the rows first so two requests never send the same message.
  const { data: claimed } = await supabase
    .from("notifications")
    .update({ sent_at: new Date().toISOString() })
    .eq("status", "queued")
    .is("sent_at", null)
    .select("id, channel, to_address, subject, body");

  for (const m of claimed ?? []) {
    const result = isDemo ? { status: "simulated" as const } : await send(m);
    await supabase
      .from("notifications")
      .update({ status: result.status, error: "error" in result ? result.error : null })
      .eq("id", m.id);
  }
  return claimed?.length ?? 0;
}

type Message = { channel: string; to_address: string; subject: string; body: string };

async function send(m: Message) {
  try {
    if (m.channel === "email" && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM,
          to: m.to_address,
          subject: m.subject,
          text: m.body,
        }),
      });
      return res.ok
        ? { status: "sent" as const }
        : { status: "failed" as const, error: `Email provider answered ${res.status}` };
    }
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (m.channel === "sms" && sid && token && process.env.TWILIO_FROM) {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` },
        body: new URLSearchParams({ From: process.env.TWILIO_FROM, To: m.to_address, Body: m.body }),
      });
      return res.ok
        ? { status: "sent" as const }
        : { status: "failed" as const, error: `SMS provider answered ${res.status}` };
    }
    return { status: "simulated" as const };
  } catch {
    return { status: "failed" as const, error: "Could not reach the provider" };
  }
}

/** Housekeeping that would otherwise need a cron job. Every step is safe to repeat. */
export async function runAutomations(supabase: SupabaseClient) {
  await supabase.rpc("generate_plan_jobs", { p_days: 14 });
  await supabase.rpc("queue_reminders");
  await deliverQueued(supabase);
}
