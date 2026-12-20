import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatDateTime } from "@/lib/format";
import { Card, inputClass, primaryButton } from "@/components/ui";
import { saveNotificationSettings, sendNow } from "./actions";
import { NOTIFICATION_KINDS } from "./kinds";

const STYLE: Record<string, string> = {
  queued: "bg-neutral-100 text-neutral-700",
  sent: "bg-emerald-100 text-emerald-800",
  simulated: "bg-blue-100 text-blue-800",
  failed: "bg-red-100 text-red-800",
};

export default async function MessagesPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");

  const [messagesRes, settingsRes] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, channel, to_address, subject, body, status, error, created_at, customers(name)")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("notification_settings").select("*").maybeSingle(),
  ]);
  const messages = messagesRes.data ?? [];
  const settings = settingsRes.data as Record<string, unknown> | null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Messages</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Sent to customers automatically. &quot;Simulated&quot; means no email or SMS provider is connected.
          </p>
        </div>
        <form action={sendNow}>
          <button className={primaryButton}>Check reminders and send</button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {messages.length === 0 ? (
            <p className="text-sm text-neutral-600">No messages yet. Book a visit or send a quote.</p>
          ) : (
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {messages.map((m) => (
                <li key={m.id} className="py-3">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{(m.customers as unknown as { name: string } | null)?.name}</span>
                      <span className="text-neutral-600">{m.subject}</span>
                      <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${STYLE[m.status]}`}>
                        {m.status}
                      </span>
                    </summary>
                    <p className="mt-2 text-xs text-neutral-500">
                      {m.channel === "sms" ? "Text" : "Email"} to {m.to_address} · {formatDateTime(m.created_at)}
                    </p>
                    <p className="mt-2 whitespace-pre-line rounded-lg bg-neutral-50 p-3 text-sm dark:bg-neutral-900">
                      {m.body}
                    </p>
                    {m.error && <p className="mt-1 text-xs text-red-600">{m.error}</p>}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 font-medium">What to send</h2>
          <form action={saveNotificationSettings} className="flex flex-col gap-3 text-sm">
            {NOTIFICATION_KINDS.map(([key, label]) => (
              <label key={key} className="flex items-center gap-3">
                <input
                  type="checkbox"
                  name={key}
                  defaultChecked={settings ? settings[key] !== false : true}
                  disabled={role !== "owner"}
                  className="h-5 w-5 accent-[var(--brand)]"
                />
                {label}
              </label>
            ))}
            <label className="flex flex-col gap-1">
              Review link
              <input
                name="reviewUrl"
                type="url"
                placeholder="https://g.page/r/your-company/review"
                defaultValue={(settings?.review_url as string | null) ?? ""}
                disabled={role !== "owner"}
                className={inputClass}
              />
            </label>
            {role === "owner" && <button className={`${primaryButton} self-start`}>Save</button>}
          </form>
        </Card>
      </div>
    </>
  );
}
