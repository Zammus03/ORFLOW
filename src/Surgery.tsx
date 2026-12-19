import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { AUTH_LABEL, fmtDate, Me, SURGERY_STATUS_LABEL, SurgeryStatus } from "./lib";
import { canWork } from "./Work";

type Run = (fn: () => Promise<unknown>) => Promise<void>;

/**
 * Cirugía: el médico marca que el paciente va a cirugía. Queda como propuesta
 * hasta que gerencia registre la autorización del propietario.
 */
export function SurgeryCard({
  me, c, data, run, open, setOpen,
}: { me: Me; c: any; data: any; run: Run; open: boolean; setOpen: (v: boolean) => void }) {
  const propose = useMutation(api.surgeries.propose);
  const editable = canWork(me, c, "registrarClinica");
  const surgeries: any[] = data.surgeries ?? [];
  if (!editable && surgeries.length === 0) return null;
  return (
    <div className="card" id="cirugia">
      <div className="toolbar">
        <h3>Cirugía</h3>
        {editable && !open && <button onClick={() => setOpen(true)}>+ Va a cirugía</button>}
      </div>
      {open && (
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await propose({
                caseId: c._id,
                procedure: String(f.get("procedure") ?? ""),
                scheduledFor: String(f.get("scheduledFor") ?? "") || undefined,
                notes: String(f.get("notes") ?? "") || undefined,
              });
              setOpen(false);
            });
          }}
        >
          <div className="row">
            <input name="procedure" placeholder="¿Qué cirugía? (ej. ovariohisterectomía, enterotomía)" required />
            <input name="scheduledFor" placeholder="¿Cuándo? (ej. hoy 18:00)" />
          </div>
          <label>Motivo / notas para el propietario<textarea name="notes" rows={2} /></label>
          <p className="muted small">Se pide la autorización del propietario a gerencia. No se puede iniciar hasta que esté autorizada.</p>
          <div className="row">
            <button className="primary">Marcar que va a cirugía</button>
            <button type="button" className="link" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </form>
      )}
      {surgeries.length === 0 && !open && <p className="muted">No va a cirugía.</p>}
      <ul className="items">
        {surgeries.map((s) => (
          <SurgeryItem key={s._id} s={s} service={data.services.find((x: any) => x._id === s.serviceId)} editable={editable} run={run} />
        ))}
      </ul>
    </div>
  );
}

function SurgeryItem({ s, service, editable, run }: { s: any; service: any; editable: boolean; run: Run }) {
  const update = useMutation(api.surgeries.update);
  const [editing, setEditing] = useState(false);
  const authorized = !service || service.authorization === "autorizado";
  const st = s.status as SurgeryStatus;
  return (
    <li>
      <div className="toolbar">
        <strong>{s.procedure}</strong>
        <span className={`tag ${st === "realizada" ? "ok" : st === "cancelada" ? "" : "warn"}`}>{SURGERY_STATUS_LABEL[st]}</span>
        {service && (
          <span className={`tag ${service.authorization === "autorizado" ? "ok" : service.authorization === "rechazado" ? "bad" : "warn"}`}>
            {AUTH_LABEL[service.authorization as keyof typeof AUTH_LABEL]}
          </span>
        )}
        <small className="muted">
          {s.surgeonIdName ? `Cirujano: ${s.surgeonIdName} · ` : ""}
          {fmtDate(s._creationTime)}
        </small>
        {editable && !editing && st !== "realizada" && st !== "cancelada" && (
          <button className="link" onClick={() => setEditing(true)}>Actualizar</button>
        )}
      </div>
      {s.scheduledFor && <p>Programada: {s.scheduledFor}</p>}
      {s.notes && <p className="pre">{s.notes}</p>}
      {s.result && <p className="pre"><strong>Resultado:</strong> {s.result}</p>}
      {editing && (
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await update({
                surgeryId: s._id,
                status: f.get("status") as SurgeryStatus,
                scheduledFor: String(f.get("scheduledFor") ?? ""),
                notes: String(f.get("notes") ?? ""),
                result: String(f.get("result") ?? ""),
              });
              setEditing(false);
            });
          }}
        >
          <div className="row">
            <select name="status" defaultValue={st} style={{ width: "auto" }}>
              {(Object.keys(SURGERY_STATUS_LABEL) as SurgeryStatus[]).map((k) => (
                <option key={k} value={k} disabled={!authorized && (k === "en_curso" || k === "realizada")}>
                  {SURGERY_STATUS_LABEL[k]}
                </option>
              ))}
            </select>
            <input name="scheduledFor" placeholder="¿Cuándo?" defaultValue={s.scheduledFor ?? ""} />
          </div>
          <label>Notas<textarea name="notes" rows={2} defaultValue={s.notes ?? ""} /></label>
          <label>Resultado / hallazgos<textarea name="result" rows={2} defaultValue={s.result ?? ""} /></label>
          {!authorized && <p className="muted small">Falta la autorización del propietario para iniciarla.</p>}
          <div className="row">
            <button className="primary">Guardar</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      )}
    </li>
  );
}
