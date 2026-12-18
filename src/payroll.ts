import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { attendanceInput, companyNameInput, defaultAttendance, employeeInput, payslipInfoInput, periodInput,
  type Employee, type PayLine, type PayrollLine, type Run } from "./schema";
import { calculateAttendancePay, periodDates } from "./attendance";

export function createPayroll(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, salaryCents INTEGER NOT NULL CHECK (salaryCents > 0),
      schedule TEXT NOT NULL CHECK (schedule IN ('monthly', 'twiceMonthly'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pay_runs (
      month TEXT NOT NULL, cutoff TEXT NOT NULL, snapshot TEXT NOT NULL,
      PRIMARY KEY(month, cutoff)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `);
  const employees = () => db.prepare("SELECT * FROM employees ORDER BY name COLLATE NOCASE, id").all() as Employee[];
  const companyName = () => String(db.prepare("SELECT value FROM settings WHERE key = 'companyName'").get()?.value ?? "");
  function saveCompanyName(input: unknown) {
    const name = companyNameInput.parse(input);
    db.prepare("INSERT INTO settings VALUES ('companyName', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(name);
    return name;
  }
  const history = () => db.prepare("SELECT snapshot FROM pay_runs ORDER BY month DESC, cutoff DESC").all()
    .map(({ snapshot }) => JSON.parse(String(snapshot)) as Run)
    .sort((a, b) => b.payday.localeCompare(a.payday, "en") || b.approvedAt.localeCompare(a.approvedAt, "en"));

  function saveEmployee(input: unknown) {
    const { id, name, salary, schedule } = employeeInput.parse(input);
    const [whole, decimal = ""] = salary.split(".");
    const cents = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
    if (!cents) throw new Error("Monthly salary must be greater than zero.");
    if (id) {
      const result = db.prepare("UPDATE employees SET name = ?, salaryCents = ?, schedule = ? WHERE id = ?")
        .run(name, cents, schedule, id);
      if (!result.changes) throw new Error("This employee could not be found.");
    } else {
      db.prepare("INSERT INTO employees VALUES (?, ?, ?, ?)").run(randomUUID(), name, cents, schedule);
    }
    return employees();
  }

  function preview(input: unknown, attendanceDraft: unknown = defaultAttendance) {
    const period = periodInput.parse(input);
    const attendance = attendanceInput.parse(attendanceDraft);
    const { month, cutoff } = period;
    const approved = db.prepare("SELECT cutoff, snapshot FROM pay_runs WHERE month = ?").all(month);
    if (approved.some((run) => run.cutoff === cutoff)) throw new Error("Payroll for this period is already approved. Open History to view it.");
    const previous = new Map<string, PayLine>();
    for (const { snapshot } of approved) {
      for (const line of (JSON.parse(String(snapshot)) as Run).lines) previous.set(line.id, line);
    }
    const eligible = employees().flatMap((employee): PayLine[] => {
      const paid = previous.get(employee.id);
      const { schedule, salaryCents } = paid ?? employee;
      if (cutoff === "monthly" ? schedule !== "monthly" || Boolean(paid) : schedule !== "twiceMonthly") return [];
      const firstHalf = Math.floor(salaryCents / 2);
      const amountCents = cutoff === "monthly" ? salaryCents : cutoff === "first" ? firstHalf : salaryCents - firstHalf;
      return [{ ...employee, schedule, salaryCents, amountCents }];
    });
    const [year, monthNumber] = month.split("-").map(Number);
    const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const day = cutoff === "first" ? 15 : cutoff === "second" ? Math.min(lastDay, 30) : lastDay;
    const payday = month + "-" + String(day).padStart(2, "0");
    const dates = periodDates(period);
    const days = new Map(dates.map(({ date, weekday }) => [date, weekday <= attendance.workweek]));
    const eligibleById = new Map(eligible.map((line) => [line.id, line]));
    const entriesByEmployee = new Map<string, Map<string, typeof attendance.entries[number]>>();
    for (const entry of attendance.entries) {
      const scheduled = days.get(entry.date);
      const employee = eligibleById.get(entry.employeeId);
      if (scheduled === undefined || !employee) {
        throw new Error("An attendance entry no longer matches an employee or date in this run. Go back and review attendance.");
      }
      if (entry.regularHours > (scheduled ? attendance.dailyHours : 0) || entry.regularHours + entry.overtimeHours > 2400) {
        throw new Error("Regular hours must fit the schedule, and combined hours cannot exceed 24 per day.");
      }
      const lateMinutes = entry.lateMinutes ?? 0;
      if (lateMinutes * 5 > entry.regularHours * 3 || (!lateMinutes && entry.latePenaltyCents)) {
        throw new Error(`${employee.name} · ${entry.date}: Late minutes must fit the regular hours. Enter late minutes before adding a penalty.`);
      }
      const entries = entriesByEmployee.get(entry.employeeId) ?? new Map();
      if (entries.has(entry.date)) throw new Error("An employee has duplicate attendance for the same date.");
      entries.set(entry.date, entry);
      entriesByEmployee.set(entry.employeeId, entries);
    }
    const scheduledHours = dates.filter(({ weekday }) => weekday <= attendance.workweek).length * attendance.dailyHours;
    const lines: PayrollLine[] = eligible.map((line) => {
      const entries = [...(entriesByEmployee.get(line.id)?.values() ?? [])];
      const regularHours = entries.reduce((hours, entry) =>
        hours + entry.regularHours - (days.get(entry.date) ? attendance.dailyHours : 0), scheduledHours);
      const overtimeHours = entries.reduce((hours, entry) => hours + entry.overtimeHours, 0);
      const lateMinutes = entries.reduce((minutes, entry) => minutes + (entry.lateMinutes ?? 0), 0);
      const latePenaltyCents = entries.reduce((cents, entry) => cents + (entry.latePenaltyCents ?? 0), 0);
      const pay = calculateAttendancePay(line.amountCents, scheduledHours, regularHours, overtimeHours, attendance.overtimeRate,
        lateMinutes, latePenaltyCents);
      const amountCents = pay.regularCents + pay.overtimeCents - (pay.lateCents ?? 0) - latePenaltyCents;
      if (amountCents < 0) throw new Error(`${line.name}: Late penalties exceed the pay available for this run.`);
      return { ...line, amountCents, attendance: pay };
    });
    const totalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
    const revision = createHash("sha256").update(JSON.stringify({ period, lines, attendance })).digest("hex");
    return { period, payday, lines, totalCents, revision, attendance };
  }

  function approve(input: unknown, revision: unknown, attendance?: unknown, payslipInfo?: unknown): Run {
    db.exec("BEGIN IMMEDIATE");
    try {
      const run = preview(input, attendance);
      if (!run.lines.length) throw new Error("There are no employees on this pay schedule.");
      if (run.revision !== revision) throw new Error("Employee pay details changed. Review payroll again.");
      const snapshot: Run = { ...run, approvedAt: new Date().toISOString(), companyName: companyName() };
      if (payslipInfo && typeof payslipInfo === "object") {
        const details = Object.fromEntries(run.lines.flatMap(({ id }) =>
          Object.hasOwn(payslipInfo, id) ? [[id, payslipInfoInput.parse((payslipInfo as Record<string, unknown>)[id])]] : []));
        if (Object.keys(details).length) snapshot.payslipInfo = details;
      }
      db.prepare("INSERT INTO pay_runs VALUES (?, ?, ?)").run(run.period.month, run.period.cutoff, JSON.stringify(snapshot));
      db.exec("COMMIT");
      return snapshot;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function deleteRun(input: unknown, approvedAt: unknown, revision: unknown) {
    const { month, cutoff } = periodInput.parse(input);
    if (typeof approvedAt !== "string" || typeof revision !== "string") throw new Error("Invalid payroll record.");
    const result = db.prepare(`
      DELETE FROM pay_runs WHERE month = ? AND cutoff = ?
        AND json_extract(snapshot, '$.approvedAt') = ? AND json_extract(snapshot, '$.revision') = ?
    `).run(month, cutoff, approvedAt, revision);
    if (!result.changes) throw new Error("This payroll has changed or was already deleted. Reopen History to check.");
  }
  function savePayslipInfo(input: unknown, approvedAt: unknown, revision: unknown, employeeId: unknown, inputInfo: unknown): Run {
    const { month, cutoff } = periodInput.parse(input);
    const info = payslipInfoInput.parse(inputInfo);
    const record = db.prepare("SELECT snapshot FROM pay_runs WHERE month = ? AND cutoff = ?").get(month, cutoff);
    const snapshot = record && String(record.snapshot);
    const run = snapshot ? JSON.parse(snapshot) as Run : undefined;
    if (!snapshot || !run || run.approvedAt !== approvedAt || run.revision !== revision ||
        typeof employeeId !== "string" || !run.lines.some(({ id }) => id === employeeId)) {
      throw new Error("This payslip is no longer available. Reopen History to check.");
    }
    const updated = { ...run, payslipInfo: { ...run.payslipInfo, [employeeId]: info } };
    const result = db.prepare("UPDATE pay_runs SET snapshot = ? WHERE month = ? AND cutoff = ? AND snapshot = ?")
      .run(JSON.stringify(updated), month, cutoff, snapshot);
    if (!result.changes) throw new Error("This payslip changed. Reopen it before saving.");
    return updated;
  }
  return { employees, saveEmployee, preview, approve, history, deleteRun, savePayslipInfo, companyName, saveCompanyName };
}
