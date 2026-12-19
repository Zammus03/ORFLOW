import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { can, currentShift, fmtDate, Me } from "./lib";

export const NOTE_LABEL = {
  evolucion: "Evolución",
  alimentacion: "Alimentación",
  medicamento: "Medicamento",
  incidente: "Incidente",
  observacion: "Observación",
  reporte_dia: "Reporte de día",
  reporte_noche: "Reporte nocturno",
} as const;
type Kind = keyof typeof NOTE_LABEL;
type Run = (fn: () => Promise<unknown>) => Promise<void>;

/** Hospitalización: cómo está ahora y su línea de evolución. */
export function HospitalCard({ me, c, notes, run, defaultKind }: { me: Me; c: any; notes: any[]; run: Run; defaultKind?: Kind }) {
  const saveSummary = useMutation(api.hospital.saveSummary);
  const addNote = useMutation(api.hospital.addNote);
  const editable = can(me, "registrarHospital") && (me.role !== "medico" || c.medicoId === me.userId) && c.status === "abierto";
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<Kind>(defaultKind ?? "evolucion");
  const [text, setText] = useState("");
  const h = c.hospital ?? {};

  async function onSummary(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "");
    await run(async () => {
      await saveSummary({ caseId: c._id, estado: s("estado"), alimentacion: s("alimentacion"), medicamentos: s("medicamentos"), observaciones: s("observaciones") });
      setEditing(false);
    });
  }

  return (
    <div className="card hospital" id="hospital">
      <div className="toolbar">
        <h3>Hospitalización</h3>
        {editable && !editing && <button className="link" onClick={() => setEditing(true)}>Actualizar estado</button>}
      </div>
      {editing ? (
        <form className="form" onSubmit={onSummary}>
          <label>Estado actual<textarea name="estado" rows={2} defaultValue={h.estado ?? ""} /></label>
          <label>Alimentación<textarea name="alimentacion" rows={2} defaultValue={h.alimentacion ?? ""} /></label>
          <label>Medicamentos<textarea name="medicamentos" rows={2} defaultValue={h.medicamentos ?? ""} /></label>
          <label>Observaciones<textarea name="observaciones" rows={2} defaultValue={h.observaciones ?? ""} /></label>
          <div className="row">
            <button className="primary">Guardar</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      ) : (
        <dl>
          <div><dt>Estado actual</dt><dd className="pre">{h.estado || <span className="muted">Sin registrar</span>}</dd></div>
          <div><dt>Alimentación</dt><dd className="pre">{h.alimentacion || <span className="muted">Sin registrar</span>}</dd></div>
          <div><dt>Medicamentos</dt><dd className="pre">{h.medicamentos || <span className="muted">Sin registrar</span>}</dd></div>
          <div><dt>Observaciones</dt><dd className="pre">{h.observaciones || <span className="muted">Sin registrar</span>}</dd></div>
        </dl>
      )}

      <h3>Evolución</h3>
      {editable && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await addNote({ caseId: c._id, kind, text });
              setText("");
            });
          }}
        >
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} style={{ width: "auto" }}>
            {Object.entries(NOTE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input placeholder="Qué pasó / cómo sigue" value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={!text.trim()}>Agregar</button>
          <button type="button" className="link" onClick={() => setKind(currentShift() === "dia" ? "reporte_dia" : "reporte_noche")}>
            Reporte de este turno
          </button>
        </form>
      )}
      {notes.length === 0 ? (
        <p className="muted">Sin notas todavía.</p>
      ) : (
        <ul className="hosp-timeline">
          {[...notes].reverse().map((n) => (
            <li key={n._id} className={`k-${n.kind}`}>
              <small className="muted">{fmtDate(n._creationTime)} · {n.authorIdName}</small>
              <br />
              <strong>{NOTE_LABEL[n.kind as Kind]}:</strong> <span className="pre">{n.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
