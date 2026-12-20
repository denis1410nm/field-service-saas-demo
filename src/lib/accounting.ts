import { csvCell } from "@/lib/csv";

export type ExportFormat = "plain" | "quickbooks" | "xero";

export type ExportInvoice = {
  id: string;
  status: string;
  total_cents: number;
  created_at: string;
  due_date: string | null;
  paid_at: string | null;
  customers: { name: string; email: string | null } | null;
  invoice_items: { description: string; quantity: number; unit_price_cents: number }[];
};

const money = (cents: number) => (cents / 100).toFixed(2);
const day = (value: string) => value.slice(0, 10);

/**
 * CSV for import into accounting software. QuickBooks and Xero take one row per
 * invoice line, grouped by the invoice number; drafts and voided ones are left out.
 */
export function accountingCsv(format: ExportFormat, invoices: ExportInvoice[]) {
  const rows: (string | number)[][] = [];
  if (format === "plain") {
    rows.push(["Invoice ID", "Customer", "Status", "Total (USD)", "Created", "Paid"]);
    for (const i of invoices) {
      rows.push([i.id, i.customers?.name ?? "", i.status, money(i.total_cents), i.created_at, i.paid_at ?? ""]);
    }
  } else {
    rows.push(
      format === "quickbooks"
        ? ["InvoiceNo", "Customer", "InvoiceDate", "DueDate", "ItemDescription", "ItemQuantity", "ItemRate", "ItemAmount"]
        : ["*InvoiceNumber", "*ContactName", "EmailAddress", "*InvoiceDate", "*DueDate", "*Description", "*Quantity", "*UnitAmount", "*AccountCode", "*TaxType"],
    );
    for (const i of invoices) {
      if (i.status !== "sent" && i.status !== "paid") continue;
      const number = `INV-${i.id.slice(0, 8).toUpperCase()}`;
      const date = day(i.created_at);
      const due = i.due_date ?? date;
      for (const line of i.invoice_items) {
        rows.push(
          format === "quickbooks"
            ? [number, i.customers?.name ?? "", date, due, line.description, line.quantity, money(line.unit_price_cents), money(line.quantity * line.unit_price_cents)]
            : [number, i.customers?.name ?? "", i.customers?.email ?? "", date, due, line.description, line.quantity, money(line.unit_price_cents), "200", "Tax Exempt"],
        );
      }
    }
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}
