import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { StaffInviteForm } from "@/components/invite-form";
import { createStaffInvite } from "./actions";

type Member = { id: string; full_name: string | null; role: string };
type PendingInvite = { id: string; role: string | null; expires_at: string };

export default async function TeamPage() {
  const { supabase, role } = await getSession();
  if (role !== "owner") redirect("/dashboard");

  const [members, invites] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role").order("created_at"),
    supabase
      .from("invites")
      .select("id, role, expires_at")
      .eq("kind", "staff")
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString()),
  ]);

  return (
    <>
      <h1 className="text-2xl font-semibold">Team</h1>

      <Card>
        <h2 className="mb-3 font-medium">Invite a team member</h2>
        <StaffInviteForm action={createStaffInvite} />
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">Members</h2>
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {((members.data ?? []) as Member[]).map((m) => (
            <li key={m.id} className="flex items-center justify-between py-2 text-sm">
              <span className="flex items-center gap-3">
                <Avatar id={m.id} name={m.full_name} />
                {m.full_name ?? "Unnamed"}
              </span>
              <span className="capitalize text-neutral-600 dark:text-neutral-400">
                {m.role}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      {((invites.data ?? []) as PendingInvite[]).length > 0 && (
        <Card>
          <h2 className="mb-3 font-medium">Pending invites</h2>
          <ul className="space-y-1 text-sm">
            {((invites.data ?? []) as PendingInvite[]).map((i) => (
              <li key={i.id} className="flex justify-between">
                <span className="capitalize">{i.role}</span>
                <span className="text-neutral-600 dark:text-neutral-400">
                  expires {formatDateTime(i.expires_at)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
