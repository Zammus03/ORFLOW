import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { fmtDate } from "./lib";

export function NotificationBell({ onOpenCase }: { onOpenCase: (id: Id<"cases">) => void }) {
  const data = useQuery(api.notifications.mine, {});
  const markRead = useMutation(api.notifications.markRead);
  const [open, setOpen] = useState(false);
  const unread = data?.unreadCount ?? 0;

  return (
    <div className="bell">
      <button className={`bell-btn ${unread ? "has" : ""}`} onClick={() => setOpen(!open)} aria-label="Notificaciones">
        🔔{unread > 0 && <span className="badge">{unread}</span>}
      </button>
      {open && (
        <div className="bell-panel">
          <div className="toolbar">
            <strong>Notificaciones</strong>
            {unread > 0 && <button className="link" onClick={() => void markRead({})}>Marcar todas como leídas</button>}
          </div>
          {!data?.items.length && <p className="muted">Sin notificaciones.</p>}
          <ul>
            {data?.items.map((n) => (
              <li
                key={n._id}
                className={n.read ? "read" : ""}
                onClick={() => {
                  void markRead({ notificationId: n._id });
                  if (n.caseId) onOpenCase(n.caseId);
                  setOpen(false);
                }}
              >
                {n.text}
                <br />
                <small className="muted">{fmtDate(n._creationTime)}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
