/** What is left on an invoice and what to ask for next. All values in cents. */
export function invoiceDue(total: number, deposit: number, paid: number) {
  const balance = Math.max(total - paid, 0);
  const depositLeft = Math.max(Math.min(deposit, total) - paid, 0);
  return {
    balance,
    due: depositLeft > 0 ? depositLeft : balance,
    isDeposit: depositLeft > 0 && depositLeft < balance,
  };
}

export function depositCents(total: number, percent: number) {
  return Math.round((total * percent) / 100);
}
