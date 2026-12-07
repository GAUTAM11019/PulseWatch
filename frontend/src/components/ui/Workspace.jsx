import {
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
  Tooltip,
} from "./tooltip";
import { Activity, CircleUserRound } from "lucide-react";
import { Badge as StatusBadge } from "./badge";
import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { ThemeSwitch } from "../../Landing";

export function Brand() {
  return (
    <span className="pw-brand">
      <b aria-hidden="true">
        <Activity size={20} />
      </b>
      PulseWatch
    </span>
  );
}

export function Topbar({ logout }) {
  return (
    <header className="pw-top">
      <Brand />
      <nav aria-label="Workspace">
        <NavLink to="/dashboard">Dashboard</NavLink>
        <NavLink to="/status-page">Status page</NavLink>
      </nav>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <ThemeSwitch />
            </span>
          </TooltipTrigger>
          <TooltipContent>Switch appearance</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <details className="account">
        <summary aria-label="Account menu">
          <CircleUserRound size={21} />
        </summary>
        <button onClick={logout}>Logout</button>
      </details>
    </header>
  );
}

export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="pw-dialog"
      aria-label={title}
      onCancel={onClose}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Close dialog" onClick={onClose}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Badge({ state }) {
  return (
    <StatusBadge variant="outline" className="pw-badge" data-state={state}>
      {state || "Unknown"}
    </StatusBadge>
  );
}
