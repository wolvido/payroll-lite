import { z } from "zod";

export const schedules = ["monthly", "twiceMonthly"] as const;
export const cutoffs = ["first", "second", "monthly"] as const;
export const employeeInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Enter an employee name.").max(120),
  salary: z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, "Enter a monthly salary with up to two decimal places."),
  schedule: z.enum(schedules),
});
export const periodInput = z.object({
  month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/),
  cutoff: z.enum(cutoffs),
});
export type EmployeeInput = z.input<typeof employeeInput>;
export type Schedule = typeof schedules[number];
export type Period = z.infer<typeof periodInput>;
export type Employee = { id: string; name: string; salaryCents: number; schedule: Schedule };
export type PayLine = Employee & { amountCents: number };
export const attendanceInput = z.object({
  workweek: z.union([z.literal(5), z.literal(6), z.literal(7)]),
  dailyHours: z.number().int().min(100).max(2400),
  overtimeRate: z.number().int().min(100).max(1000),
  entries: z.array(z.object({
    employeeId: z.uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    regularHours: z.number().int().min(0).max(2400),
    overtimeHours: z.number().int().min(0).max(2400),
  })).max(31000),
});
// Hours and multipliers are stored in hundredths.
export type Attendance = z.infer<typeof attendanceInput>;
export const defaultAttendance: Attendance = { workweek: 5, dailyHours: 800, overtimeRate: 125, entries: [] };
export type AttendanceEntry = Attendance["entries"][number];
export type AttendancePay = {
  scheduledHours: number; regularHours: number; overtimeHours: number;
  regularCents: number; overtimeCents: number;
};
export type PayrollLine = PayLine & { attendance?: AttendancePay };
export type Preview = {
  period: Period; payday: string; lines: PayrollLine[]; totalCents: number; revision: string;
  attendance?: Attendance;
};
export type Run = Preview & { approvedAt: string };
export type Theme = "light" | "dark";
export type UpdateStatus =
  | { status: "checking" | "current" | "unpublished" }
  | { status: "available" | "ready" | "restarting"; version: string }
  | { status: "downloading"; version: string; percent: number }
  | { status: "error"; message: string };
export interface PayrollApi {
  employees(): Promise<Employee[]>;
  saveEmployee(employee: EmployeeInput): Promise<Employee[]>;
  preview(period: Period, attendance?: Attendance): Promise<Preview>;
  approve(period: Period, revision: string, attendance?: Attendance): Promise<Run>;
  history(): Promise<Run[]>;
  deleteRun(period: Period, approvedAt: string, revision: string): Promise<void>;
  version(): Promise<string>;
  theme(theme: Theme): Promise<void>;
  checkUpdate(): Promise<UpdateStatus>;
  updateStatus(): Promise<UpdateStatus | null>;
  onUpdate(listener: (status: UpdateStatus) => void): () => void;
  downloadUpdate(): Promise<void>;
  restartUpdate(): Promise<void>;
  setEditorOpen(open: boolean): Promise<void>;
  savePayslipPdf(): Promise<boolean>;
}
