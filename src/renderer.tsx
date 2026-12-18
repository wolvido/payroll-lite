import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AppDialog } from "./app-dialog";
import { UpdateNotice } from "./update-notice";
import { AttendancePanel } from "./attendance-panel";
import { periodDates } from "./attendance";
import { defaultAttendance, themes, type Employee, type EmployeeInput, type PayrollApi, type PayrollLine, type Period, type PayslipInfo,
  type Preview, type Run, type Theme, type UpdateStatus } from "./schema";
import "./style.css";

declare global { interface Window { payroll: PayrollApi } }
const api = window.payroll;
const tabs = ["Payroll", "Employees", "History", "Settings"] as const;
type Tab = typeof tabs[number];
const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const date = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" });
const formatMoney = (cents: number) => money.format(cents / 100);
const formatDate = (value: string) => date.format(new Date(value + "T00:00:00Z"));
const formatHours = (value: number) => (value / 100).toLocaleString("en-PH", { maximumFractionDigits: 2 });
const employeeCount = (count: number) => `${count} ${count === 1 ? "employee" : "employees"}`;
const monthNow = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0")].join("-");
};
const cutoffName = { first: "15th", second: "30th", monthly: "Monthly" };
const runName = { first: "First half", second: "Second half", monthly: "Monthly" };
const themeNames: Record<Theme, string> = { light: "Violet light", dark: "Violet dark", "white-brown": "White & brown" };
const runKey = (run: Run) => `${run.period.month}/${run.period.cutoff}/${run.approvedAt}/${run.revision}`;
const workDates = (period: Period) => {
  const dates = periodDates(period);
  return `${formatDate(dates[0].date)} – ${formatDate(dates[dates.length - 1].date)}`;
};
const scheduleName = { monthly: "Monthly", twiceMonthly: "Twice monthly" };
const errorText = (error: unknown) => String(error instanceof Error ? error.message : error)
  .replace(/^Error invoking remote method '[^']+': Error: /, "");
const newEmployee = (): EmployeeInput => ({ name: "", salary: "", schedule: "monthly" });

function PayrollLogo({ size }: { size: number }) {
  return <svg className="payroll-logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="10" fill="currentColor" />
    <g fill="none" stroke="#fff" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 12h20v24H14zM19 19h10m-10 5h8m-8 5h3" /><path d="m25 29 2 2 4-5" />
    </g>
  </svg>;
}

function ThemeIcon({ dark }: { dark: boolean }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    {dark ? <path d="M21 13.4A9 9 0 0 1 10.6 3 9 9 0 1 0 21 13.4Z" /> :
      <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19" /></>}
  </svg>;
}

function PayTable({ lines, total, onEdit }: { lines: PayrollLine[]; total: number; onEdit: (line: PayrollLine) => void }) {
  const hasAttendance = lines.some(({ attendance }) => attendance);
  const hasLate = lines.some(({ attendance }) => attendance?.lateMinutes);
  const hasPenalty = lines.some(({ attendance }) => attendance?.latePenaltyCents);
  return <div className="table-wrap"><table>
    <thead><tr><th>Employee</th><th className="numeric">Monthly salary</th>
      {hasAttendance && <><th className="numeric">Regular pay</th><th className="numeric">Overtime pay</th></>}
      {hasLate && <th className="numeric">Late time deduction</th>}
      {hasPenalty && <th className="numeric">Late penalty</th>}
      <th className="numeric">Pay this run</th><th scope="col">Payslip</th></tr></thead>
    <tbody>{lines.map((line) => <tr key={line.id}>
      <th scope="row">{line.name}</th><td className="numeric">{formatMoney(line.salaryCents)}</td>
      {hasAttendance && <><td className="numeric">{line.attendance ? formatMoney(line.attendance.regularCents) : "—"}</td>
        <td className="numeric">{line.attendance ? formatMoney(line.attendance.overtimeCents) : "—"}</td></>}
      {hasLate && <td className="numeric">{line.attendance?.lateMinutes
        ? `${line.attendance.lateMinutes} min · ${formatMoney(-(line.attendance.lateCents ?? 0))}` : "—"}</td>}
      {hasPenalty && <td className="numeric">{line.attendance?.latePenaltyCents ? formatMoney(-line.attendance.latePenaltyCents) : "—"}</td>}
      <td className="numeric"><strong>{formatMoney(line.amountCents)}</strong></td>
      <td><button aria-label={`Edit payslip details for ${line.name}`} onClick={() => onEdit(line)}>Edit details</button></td>
    </tr>)}</tbody>
    <tfoot><tr><th scope="row" colSpan={(hasAttendance ? 4 : 2) + Number(hasLate) + Number(hasPenalty)}>Total payroll</th>
      <td className="numeric">{formatMoney(total)}</td><td /></tr></tfoot>
  </table></div>;
}

type PayslipRun = Preview & Pick<Run, "companyName" | "payslipInfo">;
const blankPayslipInfo: PayslipInfo = { company: "", employeeName: "", jobTitle: "", note: "" };

function Payslip({ run, line, close, saveDetails, draft = false }: {
  run: PayslipRun; line: PayrollLine; close: () => void;
  saveDetails: (info: PayslipInfo) => Promise<void>; draft?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const info = run.payslipInfo?.[line.id];
  const [editing, setEditing] = useState<PayslipInfo | undefined>(() => draft ? info ?? blankPayslipInfo : undefined);
  const company = info?.company || run.companyName;
  const pay = line.attendance;
  async function save() {
    setSaving(true);
    setMessage("");
    setError("");
    try { if (await api.savePayslipPdf()) setMessage("Payslip saved."); }
    catch (cause) { setError(errorText(cause)); }
    finally { setSaving(false); }
  }
  function cancelEdit() {
    if (draft) { close(); return; }
    setEditing(undefined);
    setError("");
  }
  async function saveInfo(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError("");
    try {
      await saveDetails(editing);
      if (draft) { close(); return; }
      setEditing(undefined);
      setMessage("Payslip details saved.");
    } catch (cause) { setError(errorText(cause)); }
    finally { setSaving(false); }
  }
  return <AppDialog title={editing ? "Edit payslip details" : "Payslip preview"} className="payslip-dialog"
    onCancel={() => { if (!saving) editing ? cancelEdit() : close(); }}
    actions={editing ? <><button disabled={saving} onClick={cancelEdit}>Cancel</button>
      <button key="save-details" className="primary" disabled={saving} form="payslip-details" type="submit">Save details</button></> :
      <><button disabled={saving} onClick={close}>Close</button>
        <button key="edit-details" type="button" disabled={saving} onClick={() => {
          setError(""); setMessage("");
          setEditing(info ?? blankPayslipInfo);
        }}>Edit details</button>
        <button className="primary" disabled={saving} onClick={() => void save()}>Save PDF</button></>}>
    {editing ? <form id="payslip-details" className="employee-form" onSubmit={saveInfo}>
      <p className="muted">{draft ? "These details will appear on the payslip after approval." :
        "These details appear on this employee’s payslip. Pay, attendance, and dates come from the approved run."}</p>
      <label>Company name<input maxLength={70} value={editing.company}
        onChange={(event) => setEditing({ ...editing, company: event.target.value })} placeholder={run.companyName || "Payroll Lite"} /></label>
      <label>Printed employee name<input maxLength={120} value={editing.employeeName}
        onChange={(event) => setEditing({ ...editing, employeeName: event.target.value })} placeholder={line.name} /></label>
      <label>Job title<input maxLength={70} value={editing.jobTitle}
        onChange={(event) => setEditing({ ...editing, jobTitle: event.target.value })} /></label>
      <label>Note<input maxLength={140} value={editing.note}
        onChange={(event) => setEditing({ ...editing, note: event.target.value })} /></label>
    </form> :
    <article className="payslip-paper">
      <header className="slip-header">
        <div>{!company && <PayrollLogo size={33} />}<strong>{company || "Payroll Lite"}</strong></div>
        <h2>Payslip</h2>
      </header>
      <dl className="slip-metadata">
        <div><dt>Employee</dt><dd className="slip-name">{info?.employeeName || line.name}</dd>
          <dd>{[info?.jobTitle, scheduleName[line.schedule]].filter(Boolean).join(" · ")}</dd></div>
        <div><dt>Pay period</dt><dd>{workDates(run.period)}</dd>
          <dd>Payday {formatDate(run.payday)}</dd></div>
      </dl>
      {pay && <dl className={pay.lateMinutes ? "slip-attendance slip-has-late" : "slip-attendance"}>
        <div><dt>Scheduled hours</dt><dd>{formatHours(pay.scheduledHours)}</dd></div>
        <div><dt>{pay.lateMinutes ? "Hours before lateness" : "Regular hours"}</dt><dd>{formatHours(pay.regularHours)}</dd></div>
        <div><dt>Overtime hours</dt><dd>{formatHours(pay.overtimeHours)}</dd></div>
        {Boolean(pay.lateMinutes) && <div><dt>Late minutes</dt><dd>{pay.lateMinutes}</dd></div>}
      </dl>}
      <table className="slip-earnings">
        <thead><tr><th>{pay?.lateMinutes ? "Earnings and deductions" : "Earnings"}</th><th className="numeric">Amount</th></tr></thead>
        <tbody><tr><th scope="row">Regular pay</th><td className="numeric">{formatMoney(pay?.regularCents ?? line.amountCents)}</td></tr>
          {pay && <tr><th scope="row">Overtime pay</th><td className="numeric">{formatMoney(pay.overtimeCents)}</td></tr>}
          {Boolean(pay?.lateMinutes) && <tr><th scope="row">Late time deduction</th><td className="numeric">{formatMoney(-(pay?.lateCents || 0))}</td></tr>}
          {Boolean(pay?.latePenaltyCents) && <tr><th scope="row">Late penalty</th><td className="numeric">{formatMoney(-(pay?.latePenaltyCents || 0))}</td></tr>}</tbody>
        <tfoot><tr><th scope="row">Total pay</th><td className="numeric">{formatMoney(line.amountCents)}</td></tr></tfoot>
      </table>
      {info?.note && <p className="slip-note">{info.note}</p>}
    </article>}
    {message && <p className="slip-feedback" role="status">{message}</p>}
    {error && <p className="slip-feedback failure" role="alert">{error}</p>}
  </AppDialog>;
}

function CompanySettings() {
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void api.companyName().then((company) => { setName(company); setSaved(company); })
      .catch((cause) => setError(errorText(cause)));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const company = await api.saveCompanyName(name);
      setName(company);
      setSaved(company);
      setMessage("Company name saved.");
    } catch (cause) { setError(errorText(cause)); }
    finally { setSaving(false); }
  }

  return <form className="panel" onSubmit={save}>
    <div className="panel-heading"><div><h2>Company</h2><p>This name prints on payslips for newly approved payrolls.</p></div></div>
    <div className="fields"><label>Company name<input maxLength={70} value={name} placeholder="Payroll Lite"
      disabled={saving || saved === undefined} onChange={(event) => { setName(event.target.value); setMessage(""); }} /></label></div>
    <div className="panel-actions">
      {message && <p role="status">{message}</p>}
      {error && <p className="failure" role="alert">{error}</p>}
      <button className="primary" disabled={saving || saved === undefined || saved === name.trim()}>Save company name</button>
    </div>
  </form>;
}

function App() {
  const [tab, setTab] = useState<Tab>("Payroll");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [history, setHistory] = useState<Run[]>([]);
  const [period, setPeriod] = useState<Period>({ month: monthNow(), cutoff: "monthly" });
  const [attendanceRun, setAttendanceRun] = useState<Preview>();
  const [attendance, setAttendance] = useState(defaultAttendance);
  const [attendanceNotice, setAttendanceNotice] = useState("");
  const [attendanceEmployee, setAttendanceEmployee] = useState<string>();
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const [review, setReview] = useState<Preview>();
  const [selected, setSelected] = useState<Run>();
  const [historyMonth, setHistoryMonth] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [payslip, setPayslip] = useState<{ run: Run; line: PayrollLine }>();
  const [draftPayslip, setDraftPayslip] = useState<PayrollLine>();
  const [draftPayslipInfo, setDraftPayslipInfo] = useState<NonNullable<Run["payslipInfo"]>>({});
  const [reviewCompany, setReviewCompany] = useState("");
  const [editor, setEditor] = useState<EmployeeInput>();
  const [approved, setApproved] = useState<Run>();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState<Run>();
  const [deleteError, setDeleteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editorError, setEditorError] = useState("");
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("theme") as Theme;
    return themes.includes(saved) ? saved : "light";
  });
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateStatus | null>(null);
  const [releaseNotes, setReleaseNotes] = useState(false);
  const dirty = Boolean(editor);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
    if (theme !== "dark") localStorage.setItem("light-theme", theme);
    void api.theme(theme).catch(() => undefined);
  }, [theme]);
  useEffect(() => {
    const off = api.onUpdate(setUpdate);
    void Promise.all([api.employees(), api.history(), api.version(), api.updateStatus()]).then(([people, runs, current, status]) => {
      setEmployees(people);
      setHistory(runs);
      setVersion(current);
      setUpdate(status);
      const previous = localStorage.getItem("version");
      if (previous && previous !== current) setReleaseNotes(true);
      else localStorage.setItem("version", current);
    }).catch((cause) => setError(errorText(cause)));
    return off;
  }, []);
  useEffect(() => {
    void api.setEditorOpen(dirty).catch(() => undefined);
    const guard = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  function changeTab(next: Tab) {
    setError("");
    setTab(next);
  }
  function goToPayPeriod() {
    setError("");
    setApproved(undefined);
    setReview(undefined);
    setAttendanceRun(undefined);
  }
  function goToAttendance() {
    setError("");
    setReview(undefined);
  }
  async function openAttendance(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const run = await api.preview(period);
      const eligible = new Set(run.lines.map(({ id }) => id));
      const entries = attendance.entries.filter(({ employeeId }) => eligible.has(employeeId));
      if (entries.length !== attendance.entries.length) {
        setAttendance({ ...attendance, entries });
        setAttendanceNotice("Attendance entries for employees no longer on this run were removed.");
      }
      setDoneIds((current) => current.filter((id) => eligible.has(id)));
      setAttendanceRun(run);
    }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }
  function resetAttendance() {
    setDraftPayslipInfo({});
    setAttendance(defaultAttendance);
    setAttendanceNotice("");
    setAttendanceEmployee(undefined);
    setDoneIds([]);
  }
  function changeAttendance(next: typeof attendance, employeeId?: string) {
    setAttendance(next);
    setDoneIds((current) => employeeId ? current.filter((id) => id !== employeeId) : []);
  }
  function toggleAttendanceDone(employeeId: string) {
    setDoneIds((current) => current.includes(employeeId)
      ? current.filter((id) => id !== employeeId) : [...current, employeeId]);
  }
  function changePeriod(next: Period) {
    if (period.month !== next.month || period.cutoff !== next.cutoff) resetAttendance();
    setPeriod(next);
  }
  async function reviewPayroll(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const [preview, company] = await Promise.all([api.preview(period, attendance), api.companyName()]);
      setReviewCompany(company);
      setReview(preview);
    }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }
  async function approvePayroll(preview: Preview) {
    setConfirming(false);
    setBusy(true);
    setError("");
    try {
      const run = await api.approve(preview.period, preview.revision, preview.attendance, draftPayslipInfo);
      setHistory((current) => [run, ...current]);
      setApproved(run);
      setReview(undefined);
      setAttendanceRun(undefined);
      resetAttendance();
    } catch (cause) {
      setReview(undefined);
      setError(errorText(cause));
    } finally { setBusy(false); }
  }
  async function deletePayroll(run: Run) {
    setBusy(true);
    setDeleteError("");
    try {
      await api.deleteRun(run.period, run.approvedAt, run.revision);
      setHistory((current) => current.filter((record) => runKey(record) !== runKey(run)));
      setSelected(undefined);
      setDeleting(undefined);
      if (approved && runKey(approved) === runKey(run)) setApproved(undefined);
      if (period.month === run.period.month) {
        setReview(undefined);
        setAttendanceRun(undefined);
      }
    } catch (cause) {
      setDeleteError(errorText(cause));
    } finally { setBusy(false); }
  }
  async function saveEmployee(event: FormEvent) {
    event.preventDefault();
    if (!editor) return;
    setBusy(true);
    setEditorError("");
    try {
      setEmployees(await api.saveEmployee(editor));
      setEditor(undefined);
    } catch (cause) { setEditorError(errorText(cause)); }
    finally { setBusy(false); }
  }
  function openEmployee(employee?: Employee) {
    setEditorError("");
    setEditor(employee ? { id: employee.id, name: employee.name, schedule: employee.schedule,
      salary: (employee.salaryCents / 100).toFixed(2) } : newEmployee());
  }

  const updateBusy = update?.status === "checking" || update?.status === "downloading" || update?.status === "restarting";
  const toggle = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  const payrollStep = approved ? 3 : review ? 2 : attendanceRun ? 1 : 0;
  const employeeQuery = historySearch.trim().toLocaleLowerCase();
  const matchesEmployee = (line: PayrollLine) => line.name.toLocaleLowerCase().includes(employeeQuery);
  const matchingRuns = history.filter((run) => (!historyMonth || run.period.month === historyMonth) &&
    run.lines.some(matchesEmployee)).sort((a, b) => b.payday.localeCompare(a.payday) || b.approvedAt.localeCompare(a.approvedAt));
  const activeRun = matchingRuns.find((run) => selected && runKey(run) === runKey(selected)) ?? matchingRuns[0];
  return <div className="app">
    <header className="app-header">
      <div className="brand"><PayrollLogo size={30} /><strong>Payroll Lite</strong>
        {version && <small>v{version}</small>}</div>
      <nav className="main-nav" aria-label="Main navigation">{tabs.map((item) => <button key={item}
        aria-current={tab === item ? "page" : undefined} disabled={busy} onClick={() => changeTab(item)}>{item}</button>)}</nav>
      <div className="header-actions">
        <button className="theme-button" aria-label={toggle} title={toggle}
              onClick={() => setTheme(theme === "dark"
                ? (localStorage.getItem("light-theme") === "white-brown" ? "white-brown" : "light") : "dark")}><ThemeIcon dark={theme !== "dark"} /></button>
        <button disabled={updateBusy} onClick={() => void api.checkUpdate().then(setUpdateResult)
          .catch((cause) => setUpdateResult({ status: "error", message: errorText(cause) }))}>Check for updates</button>
      </div>
    </header>
    <UpdateNotice status={update} result={updateResult} onDismiss={() => setUpdateResult(null)}
      canRestart={!dirty && !busy} dirty={dirty}
      onRestart={() => void api.restartUpdate().catch((cause) => setError(errorText(cause)))}
      onDownload={() => void api.downloadUpdate().catch((cause) => setError(errorText(cause)))} />

    <main>
      <div className="workspace">
        {error && <p className="failure error-banner" role="alert">{error}</p>}
        {tab === "Payroll" && <>
          <div className="page-heading"><div><h1>Payroll</h1><p>Choose a pay period, record attendance, then review and approve.</p></div></div>
          <ol className="steps" aria-label="Payroll steps">
            <li aria-current={payrollStep === 0 ? "step" : undefined}>
              {payrollStep > 0 ? <button type="button" disabled={busy} onClick={goToPayPeriod}>Pay period</button> : <span>Pay period</span>}
            </li>
            <li aria-current={payrollStep === 1 ? "step" : undefined}>
              {payrollStep === 2 ? <button type="button" disabled={busy} onClick={goToAttendance}>Attendance</button> : <span>Attendance</span>}
            </li>
            <li aria-current={payrollStep === 2 ? "step" : undefined}><span>Review</span></li>
            <li aria-current={payrollStep === 3 ? "step" : undefined}><span>Approved</span></li>
          </ol>
          {approved ? <section className="panel">
            <div className="panel-heading"><div><h2>Payroll approved</h2><p>{formatDate(approved.payday)} · {employeeCount(approved.lines.length)}</p></div>
              <strong className="total">{formatMoney(approved.totalCents)}</strong></div>
            <div className="panel-actions"><button onClick={() => {
              setSelected(approved); setHistoryMonth(""); setHistorySearch(""); changeTab("History");
            }}>View in history</button>
              <button className="primary" onClick={goToPayPeriod}>New payroll</button></div>
          </section> : review ? <section className="panel">
            <div className="panel-heading"><div><h2>Review payroll</h2><p>{formatDate(review.payday)} · {employeeCount(review.lines.length)}</p></div></div>
            {review.lines.length ? <PayTable lines={review.lines} total={review.totalCents} onEdit={setDraftPayslip} /> :
              <p className="empty">No employees are assigned to this payroll.</p>}
            <div className="panel-actions"><button disabled={busy} onClick={goToAttendance}>Back</button>
              <button className="primary" disabled={busy || !review.lines.length} onClick={() => setConfirming(true)}>Approve payroll</button></div>
          </section> : attendanceRun ? <AttendancePanel run={attendanceRun} value={attendance} change={changeAttendance} notice={attendanceNotice}
            selectedId={attendanceEmployee} onSelect={setAttendanceEmployee} doneIds={doneIds} onToggleDone={toggleAttendanceDone}
            onBack={goToPayPeriod} onReview={reviewPayroll} busy={busy} /> :
          employees.length ? <form className="panel" onSubmit={openAttendance}>
            <div className="panel-heading"><div><h2>Select a pay period</h2><p>Choose the schedule for this payroll run.</p></div></div>
            <div className="fields">
              <label htmlFor="period-month">Month<input id="period-month" type="month" required value={period.month}
                onChange={(event) => changePeriod({ ...period, month: event.target.value })} /></label>
              <label htmlFor="cutoff">Pay schedule<select id="cutoff" value={period.cutoff}
                onChange={(event) => changePeriod({ ...period, cutoff: event.target.value as Period["cutoff"] })}>
                <option value="monthly">Monthly · last day</option><option value="first">Twice monthly · 15th</option>
                <option value="second">Twice monthly · 30th</option></select></label>
            </div>
            <div className="panel-actions"><button className="primary" disabled={busy}>Continue to attendance</button></div>
          </form> : <section className="panel empty"><h2>Add your first employee</h2>
            <p>Enter their monthly salary and choose when they get paid.</p>
            <button className="primary" onClick={() => { changeTab("Employees"); openEmployee(); }}>Add employee</button>
          </section>}
        </>}
        {tab === "Employees" && <>
          <div className="page-heading"><div><h1>Employees</h1><p>Manage salaries and pay schedules.</p></div>
            <button className="primary" onClick={() => openEmployee()}>Add employee</button></div>
          <section className="panel">
            {employees.length ? <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Schedule</th>
              <th className="numeric">Monthly salary</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{employees.map((employee) => <tr key={employee.id}><th scope="row">{employee.name}</th>
                <td>{scheduleName[employee.schedule]}</td><td className="numeric">{formatMoney(employee.salaryCents)}</td>
                <td className="numeric"><button aria-label={`Edit ${employee.name}`} onClick={() => openEmployee(employee)}>Edit</button></td>
              </tr>)}</tbody></table></div> : <p className="empty">No employees yet.</p>}
          </section>
        </>}
        {tab === "History" && <>
          <div className="page-heading"><div><h1>Payroll history</h1><p>Find an approved run or an employee’s payslip.</p></div></div>
          {history.length ? <section className="panel" aria-label="Approved payroll runs">
            <div className="fields history-filters">
              <label>Pay period month<input type="month" value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)} /></label>
              <label>Find employee<input type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Employee name" /></label>
              {(historyMonth || historySearch) && <button onClick={() => { setHistoryMonth(""); setHistorySearch(""); }}>Clear filters</button>}
            </div>
            {activeRun ? <div className="history-layout">
              <aside className="attendance-employees history-runs" aria-labelledby="history-runs">
                <h3 id="history-runs">Payroll runs</h3>
                <ul>{matchingRuns.map((run) => <li key={runKey(run)}>
                  <button aria-pressed={runKey(run) === runKey(activeRun)} onClick={() => setSelected(run)}>
                    <span>{formatDate(run.payday)}</span>
                    <small className="muted">{runName[run.period.cutoff]} · {employeeCount(run.lines.length)}</small>
                    <small>{formatMoney(run.totalCents)}</small>
                  </button></li>)}</ul>
              </aside>
              <section aria-label="Selected payroll">
                <div className="panel-heading history-run-heading">
                  <div><h2>{runName[activeRun.period.cutoff]} payroll</h2><p>{workDates(activeRun.period)}</p>
                    <p>Payday {formatDate(activeRun.payday)} · {employeeCount(activeRun.lines.length)}</p></div>
                  <div><span className="muted">Run total</span><br /><strong className="total">{formatMoney(activeRun.totalCents)}</strong></div>
                </div>
                <div className="table-wrap"><table className="history-payslips">
                  <thead><tr><th>Employee</th><th className="numeric">Pay this run</th><th><span className="sr-only">Payslip</span></th></tr></thead>
                  <tbody>{activeRun.lines.filter(matchesEmployee).map((line) => <tr key={line.id}>
                    <th scope="row">{line.name}</th><td className="numeric">{formatMoney(line.amountCents)}</td>
                    <td className="numeric"><button aria-label={`Payslip for ${line.name}`}
                      onClick={() => setPayslip({ run: activeRun, line })}>Payslip</button></td>
                  </tr>)}</tbody>
                </table></div>
                <div className="panel-actions"><button className="failure"
                  onClick={() => { setDeleteError(""); setDeleting(activeRun); }}>Delete payroll</button></div>
              </section>
            </div> : <p className="empty">No payroll runs match these filters.</p>}
          </section> : <section className="panel empty"><p>No approved payroll runs yet.</p>
            <button className="primary" onClick={() => changeTab("Payroll")}>Go to Payroll</button></section>}
        </>}
        {tab === "Settings" && <>
          <div className="page-heading"><h1>Settings</h1></div>
          <CompanySettings />
          <section className="panel">
            <div className="panel-heading"><h2>Appearance</h2></div>
            <div className="fields"><label>Theme<select aria-label="Theme" value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>
              {themes.map((option) => <option key={option} value={option}>{themeNames[option]}</option>)}
            </select></label></div>
          </section>
        </>}
      </div>
    </main>

    {editor && <AppDialog title={editor.id ? "Edit employee" : "Add employee"} onCancel={() => { if (!busy) setEditor(undefined); }}
      actions={<><button disabled={busy} onClick={() => setEditor(undefined)}>Cancel</button>
        <button className="primary" disabled={busy} form="employee-form" type="submit">Save employee</button></>}>
      <form className="employee-form" id="employee-form" onSubmit={saveEmployee}>
        <label htmlFor="name">Employee name<input id="name" autoFocus required maxLength={120} value={editor.name}
          onChange={(event) => setEditor({ ...editor, name: event.target.value })} /></label>
        <label htmlFor="salary">Monthly salary (PHP)<input id="salary" type="number" inputMode="decimal" required min="0.01"
          max="999999999.99" step="0.01" value={editor.salary} onChange={(event) => setEditor({ ...editor, salary: event.target.value })} /></label>
        <label htmlFor="schedule">Pay schedule<select id="schedule" value={editor.schedule}
          onChange={(event) => setEditor({ ...editor, schedule: event.target.value as EmployeeInput["schedule"] })}>
          <option value="monthly">Monthly · last day of the month</option><option value="twiceMonthly">Twice monthly · 15th and 30th</option>
        </select></label>
        {editor.schedule === "twiceMonthly" && <p className="muted">Half each payday. In February, the second payday is the last day of the month.</p>}
        {editorError && <p role="alert" className="failure">{editorError}</p>}
      </form>
    </AppDialog>}
    {confirming && review && <AppDialog title="Approve payroll?" onCancel={() => setConfirming(false)}
      actions={<><button onClick={() => setConfirming(false)}>Back to review</button>
        <button className="primary" onClick={() => void approvePayroll(review)}>Approve</button></>}>
      <p>Save {formatMoney(review.totalCents)} for {formatDate(review.payday)} to History. Approved amounts are locked.</p>
    </AppDialog>}
    {deleting && <AppDialog title="Delete payroll?" onCancel={() => { if (!busy) setDeleting(undefined); }}
      actions={<><button autoFocus disabled={busy} onClick={() => setDeleting(undefined)}>Cancel</button>
        <button className="destructive" disabled={busy} onClick={() => void deletePayroll(deleting)}>Delete payroll</button></>}>
      <p>{cutoffName[deleting.period.cutoff]} payroll · {formatDate(deleting.payday)} · {formatMoney(deleting.totalCents)}</p>
      <p>This permanently removes the run and its payslips from History. You can run payroll for this period again. Any payments already made are unaffected.</p>
      {deleteError && <p role="alert" className="failure">{deleteError}</p>}
    </AppDialog>}
    {releaseNotes && <AppDialog title="What’s new" onCancel={() => { localStorage.setItem("version", version); setReleaseNotes(false); }}
      actions={<button className="primary" onClick={() => { localStorage.setItem("version", version); setReleaseNotes(false); }}>Got it</button>}>
      <p>Payroll Lite {version} is installed.</p>
    </AppDialog>}
    {review && draftPayslip && <Payslip draft line={draftPayslip}
      run={{ ...review, companyName: reviewCompany, payslipInfo: draftPayslipInfo }}
      close={() => setDraftPayslip(undefined)}
      saveDetails={async (info) => setDraftPayslipInfo((current) => ({ ...current, [draftPayslip.id]: info }))} />}
    {payslip && <Payslip {...payslip} close={() => setPayslip(undefined)} saveDetails={async (info) => {
      const { run: original, line } = payslip;
      const run = await api.savePayslipInfo(original.period, original.approvedAt, original.revision, line.id, info);
      setHistory((current) => current.map((record) => runKey(record) === runKey(run) ? run : record));
      setPayslip({ run, line: payslip.line });
    }} />}
  </div>;
}
createRoot(document.getElementById("root")!).render(<App />);
