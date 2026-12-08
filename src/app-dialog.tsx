import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

export function AppDialog({ title, children, actions, onCancel, className = "" }: {
  title: string; children: ReactNode; actions: ReactNode; onCancel: () => void; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const contentId = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className={`update-dialog ${className}`}
    aria-labelledby={titleId} aria-describedby={contentId}
    onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <h2 id={titleId}>{title}</h2>
    <div id={contentId}>{children}</div>
    {actions && <div className="workspace-actions">{actions}</div>}
  </dialog>;
}
