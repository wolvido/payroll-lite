import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { employeeInput, periodInput, type Employee, type PayLine, type Run } from "./schema";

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
  `);
  const employees = () => db.prepare("SELECT * FROM employees ORDER BY name COLLATE NOCASE, id").all() as Employee[];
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

  function preview(input: unknown) {
    const period = periodInput.parse(input);
    const { month, cutoff } = period;
    const approved = db.prepare("SELECT cutoff, snapshot FROM pay_runs WHERE month = ?").all(month);
    if (approved.some((run) => run.cutoff === cutoff)) throw new Error("Payroll for this period is already approved. Open History to view it.");
    const previous = new Map<string, PayLine>();
    for (const { snapshot } of approved) {
      for (const line of (JSON.parse(String(snapshot)) as Run).lines) previous.set(line.id, line);
    }
    const lines = employees().flatMap((employee): PayLine[] => {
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
    const totalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
    const revision = createHash("sha256").update(JSON.stringify({ period, lines })).digest("hex");
    return { period, payday, lines, totalCents, revision };
  }

  function approve(input: unknown, revision: unknown): Run {
    db.exec("BEGIN IMMEDIATE");
    try {
      const run = preview(input);
      if (!run.lines.length) throw new Error("There are no employees on this pay schedule.");
      if (run.revision !== revision) throw new Error("Employee pay details changed. Review payroll again.");
      const snapshot: Run = { ...run, approvedAt: new Date().toISOString() };
      db.prepare("INSERT INTO pay_runs VALUES (?, ?, ?)").run(run.period.month, run.period.cutoff, JSON.stringify(snapshot));
      db.exec("COMMIT");
      return snapshot;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  return { employees, saveEmployee, preview, approve, history };
}
