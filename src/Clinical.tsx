import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { EXAM_FIELDS, HISTORY_FIELDS } from "./clinicalFields";
import { can, Me } from "./lib";

type Run = (fn: () => Promise<unknown>) => Promise<void>;

/** ¿Puede esta persona escribir la parte clínica de este caso? */
export function canEditClinical(me: Me, c: any) {
  if (!can(me, "registrarClinica")) return false;
  if (me.role === "medico" && c.medicoId !== me.userId) return false;
  return c.status === "abierto";
}

function fromForm(form: HTMLFormElement, keys: readonly string[]) {
  const f = new FormData(form);
  return Object.fromEntries(keys.map((k) => [k, String(f.get(k) ?? "")]));
}

export function HistoryCard({ me, c, run, onPrint }: { me: Me; c: any; run: Run; onPrint?: () => void }) {
  const save = useMutation(api.clinical.saveHistory);
  const editable = canEditClinical(me, c);
  const [editing, setEditing] = useState(false);
  const h = c.history ?? {};
  const filled = HISTORY_FIELDS.filter(([k]) => h[k]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = fromForm(form, HISTORY_FIELDS.map(([k]) => k));
    await run(async () => {
      await save({ caseId: c._id, history: values });
      setEditing(false);
    });
  }

  return (
    <div className="card">
      <div className="toolbar">
        <h3>Anamnesis del médico</h3>
        {editable && !editing && <button onClick={() => setEditing(true)}>{filled.length ? "Editar" : "Llenar"}</button>}
        {onPrint && filled.length > 0 && !editing && <button className="link" onClick={onPrint}>Imprimir anamnesis</button>}
      </div>
      {editing ? (
        <form className="form" onSubmit={onSubmit}>
          <div className="fields">
            {HISTORY_FIELDS.map(([k, label]) => (
              <label key={k}>
                {label}
                <textarea name={k} rows={2} defaultValue={h[k] ?? ""} />
              </label>
            ))}
          </div>
          <div className="row">
            <button className="primary">Guardar anamnesis</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      ) : filled.length ? (
        <dl>
          {filled.map(([k, label]) => (
            <div key={k}><dt>{label}</dt><dd className="pre">{h[k]}</dd></div>
          ))}
        </dl>
      ) : (
        <p className="muted">Sin anamnesis todavía.</p>
      )}
    </div>
  );
}

export function ExamCard({ me, c, run, onPrint }: { me: Me; c: any; run: Run; onPrint?: () => void }) {
  const save = useMutation(api.clinical.saveExam);
  const editable = canEditClinical(me, c);
  const [editing, setEditing] = useState(false);
  const x = c.exam ?? {};
  const filled = EXAM_FIELDS.filter(([k]) => x[k]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = fromForm(e.currentTarget, EXAM_FIELDS.map(([k]) => k));
    await run(async () => {
      await save({ caseId: c._id, exam: values });
      setEditing(false);
    });
  }

  return (
    <div className="card">
      <div className="toolbar">
        <h3>Examen físico y hallazgos</h3>
        {editable && !editing && <button onClick={() => setEditing(true)}>{filled.length ? "Editar" : "Llenar"}</button>}
        {onPrint && filled.length > 0 && !editing && <button className="link" onClick={onPrint}>Imprimir con anamnesis</button>}
      </div>
      {editing ? (
        <form className="form" onSubmit={onSubmit}>
          <div className="fields short">
            {EXAM_FIELDS.filter((f) => f[2] === "short").map(([k, label]) => (
              <label key={k}>{label}<input name={k} defaultValue={x[k] ?? ""} /></label>
            ))}
          </div>
          {EXAM_FIELDS.filter((f) => f[2] === "long").map(([k, label]) => (
            <label key={k}>{label}<textarea name={k} rows={3} defaultValue={x[k] ?? ""} /></label>
          ))}
          <div className="row">
            <button className="primary">Guardar examen</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      ) : filled.length ? (
        <dl>
          {filled.map(([k, label]) => (
            <div key={k}><dt>{label}</dt><dd className="pre">{x[k]}</dd></div>
          ))}
        </dl>
      ) : (
        <p className="muted">Sin examen físico todavía.</p>
      )}
    </div>
  );
}

