"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Card, primaryButton } from "@/components/ui";
import { importCustomers, type ImportState } from "./actions";

const SAMPLE = "name,email,phone,address,tags\nJane Doe,jane@example.com,555-0100,\"12 Elm St, Austin TX\",VIP\n";

export default function ImportCustomersPage() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importCustomers, {});
  return (
    <>
      <div>
        <Link href="/customers" className="text-sm text-neutral-600 underline">← All customers</Link>
        <h1 className="text-2xl font-semibold">Import customers</h1>
        <p className="text-sm text-neutral-600">
          A CSV file from Excel or Google Sheets with the columns name and address, plus email, phone and tags if you have them.
        </p>
      </div>
      <Card>
        <form action={action} className="flex flex-col gap-3">
          <input type="file" name="file" accept=".csv,text/csv" required aria-label="CSV file" className="text-sm" />
          <button disabled={pending} className={`${primaryButton} self-start`}>{pending ? "Importing…" : "Import"}</button>
          {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
          {state.message && <p role="status" className="text-sm text-emerald-700">{state.message}</p>}
        </form>
        <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`} download="customers-example.csv" className="mt-3 inline-block text-sm underline">
          Download an example
        </a>
      </Card>
    </>
  );
}
