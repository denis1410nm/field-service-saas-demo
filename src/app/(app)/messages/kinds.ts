export const NOTIFICATION_KINDS = [
  ["job_scheduled", "Visit booked or moved"],
  ["visit_reminder", "Reminder the day before"],
  ["on_the_way", "Technician is on the way"],
  ["quote_sent", "Quote ready"],
  ["invoice_sent", "Invoice ready"],
  ["payment_reminder", "Overdue payment reminder"],
  ["payment_receipt", "Payment receipt"],
  ["review_request", "Ask for a review after the job"],
] as const;
