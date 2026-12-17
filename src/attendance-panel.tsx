import type { FormEvent } from "react";
import { periodDates } from "./attendance";
import type { Attendance, AttendanceEntry, Preview } from "./schema";

const workdayLabel = new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export function AttendancePanel({ run, value, change, notice, selectedId, onSelect, doneIds, onToggleDone, onBack, onReview, busy }: {
  run: Preview; value: Attendance; change: (value: Attendance, employeeId?: string) => void;
  notice: string;
  selectedId?: string; onSelect: (id: string) => void; doneIds: string[]; onToggleDone: (id: string) => void;
  onBack: () => void; onReview: (event: FormEvent) => void; busy: boolean;
}) {
  const employee = run.lines.find(({ id }) => id === selectedId) ?? run.lines[0];
  const employeeId = employee?.id;
  const dates = periodDates(run.period);
  const entries = new Map(value.entries.filter((entry) => entry.employeeId === employeeId).map((entry) => [entry.date, entry]));
  function setEntry(date: string, scheduled: boolean, fields: Partial<AttendanceEntry>) {
    if (!employeeId) return;
    const regular = scheduled ? value.dailyHours : 0;
    const entry = { employeeId, date, regularHours: regular, overtimeHours: 0, ...entries.get(date), ...fields };
    const retained = value.entries.filter((existing) => existing.employeeId !== employeeId || existing.date !== date);
    const isDefault = entry.regularHours === regular && !entry.overtimeHours && !entry.lateMinutes && !entry.latePenaltyCents;
    change({ ...value, entries: isDefault ? retained : [...retained, entry] }, employeeId);
  }

  function changeSchedule(workweek: Attendance["workweek"], dailyHours: number) {
    const weekdays = new Map(dates.map(({ date, weekday }) => [date, weekday]));
    change({ ...value, workweek, dailyHours, entries: value.entries.flatMap((entry) => {
      const weekday = weekdays.get(entry.date)!;
      const wasScheduled = weekday <= value.workweek;
      const isScheduled = weekday <= workweek;
      const regularHours = !isScheduled ? 0 : !wasScheduled || entry.regularHours === value.dailyHours ? dailyHours :
        entry.regularHours === Math.floor(value.dailyHours / 2) ? Math.floor(dailyHours / 2) : Math.min(entry.regularHours, dailyHours);
      const isDefault = regularHours === (isScheduled ? dailyHours : 0) && !entry.overtimeHours && !entry.lateMinutes && !entry.latePenaltyCents;
      return isDefault ? [] : [{ ...entry, regularHours }];
    }) });
  }

  return <form className="panel" onSubmit={onReview}>
    <div className="panel-heading"><div><h2>Attendance</h2><p>Scheduled days start as full days. Change any exceptions and enter overtime separately.</p></div></div>
    {notice && <p className="status" role="status">{notice}</p>}
    <div className="fields attendance-fields">
      <label>Workweek<select aria-label="Workweek" value={value.workweek} onChange={(event) =>
        changeSchedule(Number(event.target.value) as Attendance["workweek"], value.dailyHours)}>
        <option value={5}>Monday to Friday</option><option value={6}>Monday to Saturday</option><option value={7}>Every day</option>
      </select></label>
      <label>Hours per full day<input type="number" min="1" max="24" step=".01" required value={value.dailyHours / 100 || ""}
        onChange={(event) => changeSchedule(value.workweek, Math.round((event.target.valueAsNumber || 0) * 100))} /></label>
      <label>Overtime multiplier<input type="number" min="1" max="10" step=".01" required value={value.overtimeRate / 100 || ""}
        aria-describedby="overtime-default"
        onChange={(event) => change({ ...value, overtimeRate: Math.round((event.target.valueAsNumber || 0) * 100) })} /></label>
      <p id="overtime-default" className="muted attendance-overtime-note">1.25× is the ordinary-workday default. One multiplier applies to the whole run. Rest days and holidays have separate rates.</p>
      <p className="muted attendance-overtime-note">Enter regular hours before subtracting late minutes. Payroll deducts the missed time once. Enter an additional peso penalty only if it applies.</p>
    </div>
    {employee ? <div className="attendance-workspace">
      <aside className="attendance-employees" aria-labelledby="attendance-employee-list">
        <h3 id="attendance-employee-list">Employees</h3>
        <ul>{run.lines.map(({ id, name }) => <li key={id}>
          <button type="button" aria-pressed={id === employee.id} onClick={() => onSelect(id)}>
            <span>{name}</span>
            <small className={doneIds.includes(id) ? "attendance-done" : "muted"}>
              {doneIds.includes(id) ? "Done" : "To review"}
            </small>
          </button>
        </li>)}</ul>
      </aside>
      <section className="attendance-details" aria-labelledby="attendance-employee">
        <div className="attendance-employee-heading">
          <h3 id="attendance-employee">{employee.name}</h3>
          <button type="button" disabled={busy} onClick={(event) => {
            if (doneIds.includes(employee.id) || event.currentTarget.form?.reportValidity()) onToggleDone(employee.id);
          }}>{doneIds.includes(employee.id) ? "Mark not done" : "Mark done"}</button>
        </div>
        <div className="table-wrap attendance-table"><table>
          <thead><tr><th>Date</th><th>Attendance</th><th>Regular hours</th><th>Late minutes</th><th>Late penalty (₱)</th><th>Overtime hours</th></tr></thead>
          <tbody>{dates.map(({ date, weekday }) => {
            const scheduled = weekday <= value.workweek;
            const entry = entries.get(date);
            const regular = entry?.regularHours ?? (scheduled ? value.dailyHours : 0);
            const overtime = entry?.overtimeHours ?? 0;
            const late = entry?.lateMinutes ?? 0;
            const penalty = entry?.latePenaltyCents ?? 0;
            const half = Math.floor(value.dailyHours / 2);
            const mode = regular === value.dailyHours ? "full" : regular === half ? "half" : regular === 0 ? "absent" : "partial";
            const label = workdayLabel.format(new Date(date + "T00:00:00Z"));
            return <tr key={date}><th scope="row"><time dateTime={date}>{label}</time></th>
              <td>{scheduled ? <select aria-label={label + " attendance"} value={mode} onChange={(event) => {
                const option = event.target.value;
                const hours = option === "full" ? value.dailyHours : option === "half" ? half :
                  option === "absent" ? 0 : Math.min(value.dailyHours - 1, half + 100);
                setEntry(date, scheduled, { regularHours: hours });
              }}><option value="full">Full day</option><option value="half">Half day</option>
                <option value="partial">Partial hours</option><option value="absent">Absent</option></select> : <span className="muted">Rest day</span>}</td>
              <td>{scheduled ? <input aria-label={label + " regular hours"} type="number" min="0" max={value.dailyHours / 100}
                required step=".01" value={regular / 100}
                onChange={(event) => setEntry(date, scheduled, { regularHours: Math.round((event.target.valueAsNumber || 0) * 100) })} /> : "0"}</td>
              <td>{(scheduled && regular > 0) || late > 0 ? <input aria-label={label + " late minutes"}
                type="number" min="0" max={Math.floor(regular * 3 / 5)} step="1" value={late || ""} placeholder="0"
                onChange={(event) => {
                  const minutes = event.target.valueAsNumber || 0;
                  setEntry(date, scheduled, { lateMinutes: minutes, latePenaltyCents: minutes > 0 ? penalty : 0 });
                }} /> : <span className="muted">—</span>}</td>
              <td>{late > 0 ? <input aria-label={label + " late penalty"} type="number" min="0" max="9999999.99"
                step=".01" value={penalty ? penalty / 100 : ""} placeholder="0.00"
                onChange={(event) => setEntry(date, scheduled, { latePenaltyCents: Math.round((event.target.valueAsNumber || 0) * 100) })} />
                : <span className="muted">—</span>}</td>
              <td><input aria-label={label + " overtime hours"} type="number" min="0" max={(2400 - regular) / 100} step=".01" value={overtime / 100}
                onChange={(event) => setEntry(date, scheduled, { overtimeHours: Math.round((event.target.valueAsNumber || 0) * 100) })} /></td>
            </tr>;
          })}</tbody>
        </table></div>
      </section>
    </div> : <p className="empty">No employees are assigned to this payroll.</p>}
    <div className="panel-actions"><button type="button" onClick={onBack} disabled={busy}>Back</button>
      <button className="primary" disabled={busy || !run.lines.length}>Review payroll</button></div>
  </form>;
}
