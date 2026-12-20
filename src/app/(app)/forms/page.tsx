import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { Card, Field, inputClass, primaryButton } from "@/components/ui";
import type { FormField } from "@/lib/forms";
import { createTemplate, deleteTemplate } from "./actions";

export default async function FormsPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");
  const [templates, services] = await Promise.all([
    supabase.from("form_templates").select("id, name, fields, services(name)").order("name"),
    supabase.from("services").select("id, name").order("name"),
  ]);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Job forms</h1>
        <p className="text-sm text-neutral-600">
          Readings and checks technicians fill in on site. Every new job of the chosen service gets the form.
        </p>
      </div>
      {(templates.data ?? []).map((t) => (
        <Card key={t.id}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-medium">{t.name}</h2>
              <p className="text-sm text-neutral-500">{(t.services as unknown as { name: string } | null)?.name}</p>
            </div>
            <form action={deleteTemplate}>
              <input type="hidden" name="templateId" value={t.id} />
              <button className="text-xs text-red-600 underline">Delete</button>
            </form>
          </div>
          <ul className="mt-2 text-sm">
            {(t.fields as FormField[]).map((f) => (
              <li key={f.label}>
                {f.label}
                {f.required ? " *" : ""} <span className="text-neutral-500">· {f.type}{f.unit ? `, ${f.unit}` : ""}</span>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <Card>
        <h2 className="mb-3 font-medium">New form</h2>
        <form action={createTemplate} className="grid grid-cols-1 gap-3">
          <Field label="Name"><input name="name" required placeholder="AC readings" className={inputClass} /></Field>
          <Field label="Service">
            <select name="serviceId" required className={inputClass}>
              <option value="">Choose…</option>
              {(services.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Fields, one per line: Label | text, number or check | unit. End the label with * if required.">
            <textarea name="fields" required rows={5} placeholder={"Suction pressure* | number | psi\nDrain is clear* | check\nRecommendations"} className={inputClass} />
          </Field>
          <button className={`${primaryButton} justify-self-start`}>Create form</button>
        </form>
      </Card>
    </>
  );
}
