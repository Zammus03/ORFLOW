import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { AUTH_LABEL, errorText, fmtDate, PRIORITY_LABEL, priorityClass } from "./lib";

/** Panel de autorizaciones: cada cambio le llega como aviso al médico. */
export function Authorizations({ onOpen, embedded }: { onOpen: (id: Id<"cases">) => void; embedded?: boolean }) {
  const rows = useQuery(api.services.pending, {}) as any[] | undefined;
  if (rows === undefined) return <p className="muted">Cargando…</p>;
  return (
    <section>
      {!embedded && <h2>Autorizaciones</h2>}
      {rows.length === 0 ? (
        <p className="muted">No hay autorizaciones pendientes.</p>
      ) : (
        <div className="auth-list">
          {rows.map((s) => <AuthRow key={s._id} s={s} onOpen={onOpen} />)}
        </div>
      )}
    </section>
  );
}

function AuthRow({ s, onOpen }: { s: any; onOpen: (id: Id<"cases">) => void }) {
  const set = useMutation(api.services.setAuthorization);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function decide(authorization: "autorizado" | "rechazado" | "en_conversacion", fallback: string) {
    setError(null);
    try {
      await set({ serviceId: s._id, authorization, note: note.trim() || fallback });
      setNote("");
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="card auth-card">
      <div className="toolbar">
        <strong>{s.name}</strong>
        <span className={`tag ${s.authorization === "en_conversacion" ? "" : "warn"}`}>{AUTH_LABEL[s.authorization as keyof typeof AUTH_LABEL]}</span>
        {s.priority !== "normal" && <span className={`tag ${priorityClass(s.priority)}`}>{PRIORITY_LABEL[s.priority as keyof typeof PRIORITY_LABEL]}</span>}
        <button className="link" onClick={() => onOpen(s.caseId)}>Abrir caso</button>
      </div>
      <p>
        <strong>{s.petName}</strong> <span className="muted">{s.caseCode}</span> · Propietario: {s.ownerName}
        {s.ownerPhone && <> · <a href={`tel:${s.ownerPhone}`}>{s.ownerPhone}</a></>}
      </p>
      <p className="muted small">Pidió {s.requestedByName} · {fmtDate(s._creationTime)}</p>
      {s.reason && <p>Motivo: {s.reason}</p>}
      <p className="muted small">Costo: se definirá más adelante.</p>
      {s.authorizationNote && <p className="muted small">Última nota: {s.authorizationNote}</p>}
      <div className="row">
        <input placeholder="Nota (opcional): qué dijo el propietario" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="row">
        <button className="primary" onClick={() => decide("autorizado", "Aprobado")}>Aprobar</button>
        <button onClick={() => decide("autorizado", "Aprobado por teléfono")}>Aprobado por teléfono</button>
        <button onClick={() => decide("en_conversacion", "En conversación")}>En conversación</button>
        <button className="danger-btn" onClick={() => decide("rechazado", "Rechazado")}>Rechazar</button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
