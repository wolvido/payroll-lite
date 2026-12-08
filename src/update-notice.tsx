import { AppDialog } from "./app-dialog";
import type { UpdateStatus } from "./schema";

export function UpdateNotice({ status, result, onDismiss, onDownload, onRestart, canRestart, dirty }: {
  status: UpdateStatus | null;
  result: UpdateStatus | null;
  onDismiss: () => void;
  onDownload: () => void;
  onRestart: () => void;
  canRestart: boolean;
  dirty: boolean;
}) {
  if (status?.status === "restarting") return <AppDialog title="Updating Payroll Lite"
    onCancel={() => undefined} actions={null}>
    <p>Preparing to install Payroll Lite {status.version}. The installer will show progress, then Payroll Lite will reopen automatically.</p>
    <progress className="update-progress" aria-label="Preparing the Payroll Lite update" />
  </AppDialog>;

  const displayed = status?.status === "downloading" ? status : result ?? status;
  if (!displayed) return null;
  let message: string;
  let action;
  switch (displayed.status) {
    case "ready":
      message = `Payroll Lite ${displayed.version} is ready to install.`;
      action = <button className="primary" onClick={() => { if (result) onDismiss(); onRestart(); }}
        disabled={!canRestart}>Restart to update</button>;
      break;
    case "available":
      message = `Payroll Lite ${displayed.version} is available.`;
      action = <button className="primary" onClick={() => { if (result) onDismiss(); onDownload(); }}>Download installer</button>;
      break;
    case "downloading":
      return <div className="status">
        <span role="status">Downloading Payroll Lite {displayed.version}… {displayed.percent}%</span>
        <progress className="update-progress" aria-label="Downloading the Payroll Lite update"
          value={displayed.percent} max={100} />
      </div>;
    case "current":
      message = "You’re up to date.";
      break;
    case "unpublished":
      message = "No public Payroll Lite release is available yet.";
      break;
    case "error":
      message = displayed.message;
      break;
    default:
      return null;
  }

  const restartHint = displayed.status === "ready" && dirty &&
    <span className="muted">Save or close the employee form first.</span>;
  if (result) return <AppDialog title="Check for updates" onCancel={onDismiss} actions={<>
    {action}
    <button className="secondary" autoFocus onClick={onDismiss}>OK</button>
  </>}>
    <p>{message}</p>
    {restartHint}
  </AppDialog>;
  if (!action) return null;
  return <div className="status workspace-actions">
    <span role="status">{message}</span>
    {action}
    {restartHint}
  </div>;
}
