import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AppDialog } from "./app-dialog";
import { UpdateNotice } from "./update-notice";
import type { Employee, EmployeeInput, PayrollApi, PayLine, Period, Preview, Run, Theme, UpdateStatus } from "./schema";
import "./style.css";

declare global { interface Window { payroll: PayrollApi } }
const api = window.payroll;
const tabs = ["Payroll", "Employees", "History"] as const;
type Tab = typeof tabs[number];
const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const date = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" });
const formatMoney = (cents: number) => money.format(cents / 100);
const formatDate = (value: string) => date.format(new Date(value + "T00:00:00Z"));
const monthNow = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0")].join("-");
};
const cutoffName = { first: "15th", second: "30th", monthly: "Monthly" };
const scheduleName = { monthly: "Monthly", twiceMonthly: "Twice monthly" };
const errorText = (error: unknown) => String(error instanceof Error ? error.message : error)
  .replace(/^Error invoking remote method '[^']+': Error: /, "");
const newEmployee = (): EmployeeInput => ({ name: "", salary: "", schedule: "monthly" });

function ThemeIcon({ dark }: { dark: boolean }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    {dark ? <path d="M21 13.4A9 9 0 0 1 10.6 3 9 9 0 1 0 21 13.4Z" /> :
      <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19" /></>}
  </svg>;
}

function PayTable({ lines, total }: { lines: PayLine[]; total: number }) {
  return <div className="table-wrap"><table>
    <thead><tr><th>Employee</th><th className="numeric">Monthly salary</th><th className="numeric">Pay this run</th></tr></thead>
    <tbody>{lines.map((line) => <tr key={line.id}>
      <th scope="row">{line.name}</th><td className="numeric">{formatMoney(line.salaryCents)}</td>
      <td className="numeric"><strong>{formatMoney(line.amountCents)}</strong></td>
    </tr>)}</tbody>
    <tfoot><tr><th scope="row">Total payroll</th><td></td><td className="numeric">{formatMoney(total)}</td></tr></tfoot>
  </table></div>;
}

function App() {
  const [tab, setTab] = useState<Tab>("Payroll");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [history, setHistory] = useState<Run[]>([]);
  const [period, setPeriod] = useState<Period>({ month: monthNow(), cutoff: "monthly" });
  const [review, setReview] = useState<Preview>();
  const [selected, setSelected] = useState<Run>();
  const [editor, setEditor] = useState<EmployeeInput>();
  const [approved, setApproved] = useState<Run>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editorError, setEditorError] = useState("");
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem("theme") === "dark" ? "dark" : "light");
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateStatus | null>(null);
  const [releaseNotes, setReleaseNotes] = useState(false);
  const dirty = Boolean(editor);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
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
  async function reviewPayroll(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { setReview(await api.preview(period)); }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }
  async function approvePayroll(preview: Preview) {
    setConfirming(false);
    setBusy(true);
    setError("");
    try {
      const run = await api.approve(preview.period, preview.revision);
      setHistory((current) => [run, ...current]);
      setApproved(run);
      setReview(undefined);
    } catch (cause) {
      setReview(undefined);
      setError(errorText(cause));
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
  const toggle = theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  return <div className="app">
    <header className="app-header">
      <div className="brand"><img src="./logo.svg" alt="" width="30" height="30" /><strong>Payroll Lite</strong>
        {version && <small>v{version}</small>}</div>
      <nav className="main-nav" aria-label="Main navigation">{tabs.map((item) => <button key={item}
        aria-current={tab === item ? "page" : undefined} disabled={busy} onClick={() => changeTab(item)}>{item}</button>)}</nav>
      <div className="header-actions">
        <button className="theme-button" aria-label={toggle} title={toggle}
          onClick={() => setTheme(theme === "light" ? "dark" : "light")}><ThemeIcon dark={theme === "light"} /></button>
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
          <div className="page-heading"><div><h1>Payroll</h1><p>Choose a pay period, review the amounts, then approve payroll.</p></div></div>
          <ol className="steps" aria-label="Payroll steps">
            {["Pay period", "Review", "Approved"].map((label, index) => <li key={label}
              aria-current={index === (approved ? 2 : review ? 1 : 0) ? "step" : undefined}>{label}</li>)}
          </ol>
          {approved ? <section className="panel">
            <div className="panel-heading"><div><h2>Payroll approved</h2><p>{formatDate(approved.payday)} · {approved.lines.length} employees</p></div>
              <strong className="total">{formatMoney(approved.totalCents)}</strong></div>
            <div className="panel-actions"><button onClick={() => { setSelected(approved); changeTab("History"); }}>View in history</button>
              <button className="primary" onClick={() => setApproved(undefined)}>New payroll</button></div>
          </section> : review ? <section className="panel">
            <div className="panel-heading"><div><h2>Review payroll</h2><p>{formatDate(review.payday)} · {review.lines.length} employees</p></div></div>
            {review.lines.length ? <PayTable lines={review.lines} total={review.totalCents} /> :
              <p className="empty">No employees are assigned to this payroll.</p>}
            <div className="panel-actions"><button disabled={busy} onClick={() => setReview(undefined)}>Back</button>
              <button className="primary" disabled={busy || !review.lines.length} onClick={() => setConfirming(true)}>Approve payroll</button></div>
          </section> : employees.length ? <form className="panel" onSubmit={reviewPayroll}>
            <div className="panel-heading"><div><h2>Select a pay period</h2><p>Choose the schedule for this payroll run.</p></div></div>
            <div className="fields">
              <label htmlFor="period-month">Month<input id="period-month" type="month" required value={period.month}
                onChange={(event) => setPeriod({ ...period, month: event.target.value })} /></label>
              <label htmlFor="cutoff">Pay schedule<select id="cutoff" value={period.cutoff}
                onChange={(event) => setPeriod({ ...period, cutoff: event.target.value as Period["cutoff"] })}>
                <option value="monthly">Monthly · last day</option><option value="first">Twice monthly · 15th</option>
                <option value="second">Twice monthly · 30th</option></select></label>
            </div>
            <div className="panel-actions"><button className="primary" disabled={busy}>Review payroll</button></div>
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
          <div className="page-heading"><div><h1>History</h1><p>Approved payroll runs and their saved amounts.</p></div></div>
          <section className="panel">
            {selected ? <>
              <div className="panel-heading"><div><h2>{formatDate(selected.payday)}</h2><p>{cutoffName[selected.period.cutoff]} payroll</p></div>
                <button onClick={() => setSelected(undefined)}>Back to history</button></div>
              <PayTable lines={selected.lines} total={selected.totalCents} />
            </> : history.length ? <div className="table-wrap"><table><thead><tr><th>Payday</th><th>Schedule</th><th>Employees</th>
              <th className="numeric">Total</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{history.map((run) => <tr key={run.period.month + run.period.cutoff}><th scope="row">{formatDate(run.payday)}</th>
                <td>{cutoffName[run.period.cutoff]}</td><td>{run.lines.length}</td><td className="numeric">{formatMoney(run.totalCents)}</td>
                <td className="numeric"><button onClick={() => setSelected(run)}>View</button></td></tr>)}</tbody></table></div> :
              <p className="empty">No approved payroll runs yet.</p>}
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
    {releaseNotes && <AppDialog title="What’s new" onCancel={() => { localStorage.setItem("version", version); setReleaseNotes(false); }}
      actions={<button className="primary" onClick={() => { localStorage.setItem("version", version); setReleaseNotes(false); }}>Got it</button>}>
      <p>Payroll Lite {version} is installed.</p>
    </AppDialog>}
  </div>;
}
createRoot(document.getElementById("root")!).render(<App />);
