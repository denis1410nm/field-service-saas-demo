export type Availability = {
  hours: { profileId: string; days: number[]; start: string; end: string }[];
  off: { profileId: string; from: string; to: string }[];
};

/** Why a technician is not working on a date (YYYY-MM-DD), or null. */
export function unavailable(a: Availability, profileId: string, date: string) {
  if (a.off.some((o) => o.profileId === profileId && o.from <= date && date <= o.to)) return "Time off";
  const hours = a.hours.find((h) => h.profileId === profileId);
  if (hours && !hours.days.includes(new Date(`${date}T12:00:00Z`).getUTCDay())) return "Day off";
  return null;
}
