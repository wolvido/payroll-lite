import type { Attendance, AttendancePay, Period } from "./schema";

export function periodDates({ month, cutoff }: Period) {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const first = cutoff === "second" ? 16 : 1;
  const last = cutoff === "first" ? 15 : lastDay;
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const day = first + index;
    const weekday = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay() || 7;
    return { date: month + "-" + String(day).padStart(2, "0"), weekday };
  });
}

export function calculateAttendancePay(baseCents: number, scheduledHours: number, regularHours: number,
  overtimeHours: number, overtimeRate: Attendance["overtimeRate"], lateMinutes: number, latePenaltyCents: number): AttendancePay {
  const base = BigInt(baseCents);
  const scheduled = BigInt(scheduledHours);
  const round = (numerator: bigint, denominator: bigint) =>
    Number((numerator + denominator / 2n) / denominator);
  // Convert both time units to 1/300 of an hour without rounding individual late entries.
  const regularCents = round(base * BigInt(regularHours), scheduled);
  const afterLate = round(base * (BigInt(regularHours) * 3n - BigInt(lateMinutes) * 5n), scheduled * 3n);
  return {
    scheduledHours, regularHours, overtimeHours,
    regularCents, lateMinutes, lateCents: regularCents - afterLate, latePenaltyCents,
    overtimeCents: round(base * BigInt(overtimeHours) * BigInt(overtimeRate), scheduled * 100n),
  };
}
