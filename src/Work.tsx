import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { Attachments } from "./Attachments";
import {
  can,
  EXTERNAL_CATEGORY_LABEL,
  EXTERNAL_STATUS_LABEL,
  fmtDate,
  Me,
  REPORT_TYPE_LABEL,
  REVIEW_LABEL,
  STUDY_LABEL,
  STUDY_STATUS_LABEL,
} from "./lib";

type Run = (fn: () => Promise<unknown>) => Promise<void>;
type Props = { me: Me; c: any; data: any; run: Run; open: boolean; setOpen: (v: boolean) => void };

function isMine(me: Me, c: any) {
  return me.role !== "medico" || c.medicoId === me.userId;
}
export function canWork(me: Me, c: any, p: Parameters<typeof can>[1]) {
  return can(me, p) && isMine(me, c) && c.status === "abierto";
}

function statusTag(s: string) {
  return s === "con_resultado" || s === "aprobado" ? "ok" : s === "cancelado" ? "" : s === "devuelto" ? "bad" : "warn";
}

/* ---------- Estudios ---------- */

export function StudiesCard({ me, c, data, run, open, setOpen }: Props) {
  const request = useMutation(api.studies.request);
  const editable = canWork(me, c, "gestionarEstudios");
  return (
    <div className="card" id="estudios">
      <div className="toolbar">
        <h3>Estudios</h3>
        {editable && !open && <button onClick={() => setOpen(true)}>+ Agregar estudio</button>}
      </div>
      {open && (
        <form
          className="row"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await request({ caseId: c._id, type: f.get("type") as any, reason: String(f.get("reason")) });
              setOpen(false);
            });
          }}
        >
          <select name="type" defaultValue="laboratorio" style={{ width: "auto" }}>
            {Object.entries(STUDY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input name="reason" placeholder="Motivo (ej. hemograma completo, tórax 2 proyecciones)" required />
          <button className="primary">Solicitar</button>
          <button type="button" className="link" onClick={() => setOpen(false)}>Cancelar</button>
        </form>
      )}
      {data.studies.length === 0 && !open && <p className="muted">Sin estudios. Si el médico necesita uno, puede agregarlo aquí.</p>}
      {data.studies.some((s: any) => s.atIntake) && (
        <>
          <h4>Requeridos al ingreso</h4>
          <ul className="items">
            {data.studies.filter((s: any) => s.atIntake).map((s: any) => (
              <StudyItem key={s._id} s={s} c={c} media={data.media} editable={editable} run={run} />
            ))}
          </ul>
        </>
      )}
      {data.studies.some((s: any) => !s.atIntake) && (
        <>
          {data.studies.some((s: any) => s.atIntake) && <h4>Agregados durante la atención</h4>}
          <ul className="items">
            {data.studies.filter((s: any) => !s.atIntake).map((s: any) => (
              <StudyItem key={s._id} s={s} c={c} media={data.media} editable={editable} run={run} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function StudyItem({ s, c, media, editable, run }: { s: any; c: any; media: any[]; editable: boolean; run: Run }) {
  const update = useMutation(api.studies.update);
  const [editing, setEditing] = useState(false);
  return (
    <li>
      <div className="toolbar">
        <strong>{STUDY_LABEL[s.type as keyof typeof STUDY_LABEL]}</strong>
        <span className={`tag ${statusTag(s.status)}`}>{STUDY_STATUS_LABEL[s.status as keyof typeof STUDY_STATUS_LABEL]}</span>
        <small className="muted">Pidió {s.requestedByName} · {fmtDate(s._creationTime)}</small>
        {editable && !editing && <button className="link" onClick={() => setEditing(true)}>Actualizar</button>}
      </div>
      <p>Motivo: {s.reason}</p>
      {s.result && <p className="pre"><strong>Resultado:</strong> {s.result}</p>}
      {s.comments && <p className="pre muted">{s.comments}</p>}
      {editing && (
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await update({
                studyId: s._id,
                status: f.get("status") as any,
                result: String(f.get("result") ?? ""),
                comments: String(f.get("comments") ?? ""),
              });
              setEditing(false);
            });
          }}
        >
          <label>
            Estado
            <select name="status" defaultValue={s.status}>
              {Object.entries(STUDY_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label>Resultado<textarea name="result" rows={3} defaultValue={s.result ?? ""} /></label>
          <label>Comentarios<textarea name="comments" rows={2} defaultValue={s.comments ?? ""} /></label>
          <div className="row">
            <button className="primary">Guardar</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      )}
      <Attachments caseId={c._id} media={media} target={{ studyId: s._id }} editable={editable} compact />
    </li>
  );
}

/* ---------- Servicios externos / interconsultas ---------- */

export function ExternalsCard({ me, c, data, run, open, setOpen }: Props) {
  const request = useMutation(api.externals.request);
  const editable = canWork(me, c, "gestionarEstudios");
  return (
    <div className="card" id="externos">
      <div className="toolbar">
        <h3>Servicios externos e interconsultas</h3>
        {editable && !open && <button onClick={() => setOpen(true)}>+ Solicitar</button>}
      </div>
      {open && (
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await request({
                caseId: c._id,
                category: f.get("category") as any,
                service: String(f.get("service")),
                provider: String(f.get("provider") ?? ""),
                reason: String(f.get("reason")),
              });
              setOpen(false);
            });
          }}
        >
          <div className="row">
            <label>
              Tipo
              <select name="category" defaultValue="especialista">
                {Object.entries(EXTERNAL_CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label>Qué se solicita<input name="service" required placeholder="Oftalmólogo, MRI, cremación…" /></label>
            <label>A quién<input name="provider" placeholder="Especialista, hospital o laboratorio" /></label>
          </div>
          <label>Por qué<input name="reason" required /></label>
          <div className="row">
            <button className="primary">Solicitar</button>
            <button type="button" className="link" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </form>
      )}
      {data.externals.length === 0 && !open && <p className="muted">Nada fuera de la clínica.</p>}
      <ul className="items">
        {data.externals.map((x: any) => (
          <ExternalItem key={x._id} x={x} c={c} media={data.media} editable={editable} run={run} />
        ))}
      </ul>
    </div>
  );
}

function ExternalItem({ x, c, media, editable, run }: { x: any; c: any; media: any[]; editable: boolean; run: Run }) {
  const update = useMutation(api.externals.update);
  const [editing, setEditing] = useState(false);
  return (
    <li>
      <div className="toolbar">
        <strong>{x.service}</strong>
        <small className="muted">{EXTERNAL_CATEGORY_LABEL[x.category as keyof typeof EXTERNAL_CATEGORY_LABEL]}{x.provider ? ` · ${x.provider}` : ""}</small>
        <span className={`tag ${statusTag(x.status)}`}>{EXTERNAL_STATUS_LABEL[x.status as keyof typeof EXTERNAL_STATUS_LABEL]}</span>
        <small className="muted">Pidió {x.requestedByName} · {fmtDate(x._creationTime)}</small>
        {editable && !editing && <button className="link" onClick={() => setEditing(true)}>Actualizar</button>}
      </div>
      <p>Por qué: {x.reason}</p>
      {x.result && <p className="pre"><strong>Resultado:</strong> {x.result}</p>}
      {x.comments && <p className="pre muted">{x.comments}</p>}
      {editing && (
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await update({
                externalId: x._id,
                status: f.get("status") as any,
                provider: String(f.get("provider") ?? ""),
                result: String(f.get("result") ?? ""),
                comments: String(f.get("comments") ?? ""),
              });
              setEditing(false);
            });
          }}
        >
          <div className="row">
            <label>
              Estado
              <select name="status" defaultValue={x.status}>
                {Object.entries(EXTERNAL_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label>A quién<input name="provider" defaultValue={x.provider ?? ""} /></label>
          </div>
          <label>Resultado<textarea name="result" rows={3} defaultValue={x.result ?? ""} /></label>
          <label>Comentarios<textarea name="comments" rows={2} defaultValue={x.comments ?? ""} /></label>
          <div className="row">
            <button className="primary">Guardar</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      )}
      <Attachments caseId={c._id} media={media} target={{ externalId: x._id }} editable={editable} compact />
    </li>
  );
}

/* ---------- Recetas ---------- */

const emptyItem = { medication: "", dose: "", frequency: "", duration: "", route: "" };

export function PrescriptionsCard({
  me, c, data, run, open, setOpen, onPrint,
}: Props & { onPrint: (id: Id<"prescriptions">) => void }) {
  const create = useMutation(api.prescriptions.create);
  const editable = canWork(me, c, "registrarClinica");
  const [items, setItems] = useState([{ ...emptyItem }]);
  const [indications, setIndications] = useState("");
  const set = (i: number, k: keyof typeof emptyItem, val: string) =>
    setItems(items.map((it, j) => (j === i ? { ...it, [k]: val } : it)));

  return (
    <div className="card" id="recetas">
      <div className="toolbar">
        <h3>Recetas</h3>
        {editable && !open && <button onClick={() => setOpen(true)}>+ Nueva receta</button>}
      </div>
      {open && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await create({ caseId: c._id, items, indications });
              setItems([{ ...emptyItem }]);
              setIndications("");
              setOpen(false);
            });
          }}
        >
          {items.map((it, i) => (
            <div className="row" key={i}>
              <input placeholder="Medicamento" value={it.medication} onChange={(e) => set(i, "medication", e.target.value)} />
              <input placeholder="Dosis" value={it.dose} onChange={(e) => set(i, "dose", e.target.value)} />
              <input placeholder="Cada cuánto" value={it.frequency} onChange={(e) => set(i, "frequency", e.target.value)} />
              <input placeholder="Por cuánto tiempo" value={it.duration} onChange={(e) => set(i, "duration", e.target.value)} />
              <input placeholder="Vía (oral, SC…)" value={it.route} onChange={(e) => set(i, "route", e.target.value)} />
            </div>
          ))}
          <button type="button" className="link" onClick={() => setItems([...items, { ...emptyItem }])}>+ Otro medicamento</button>
          <label>Indicaciones<textarea rows={2} value={indications} onChange={(e) => setIndications(e.target.value)} /></label>
          <div className="row">
            <button className="primary">Guardar receta</button>
            <button type="button" className="link" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </form>
      )}
      {data.prescriptions.length === 0 && !open && <p className="muted">Sin recetas.</p>}
      <ul className="items">
        {data.prescriptions.map((p: any) => (
          <li key={p._id}>
            <div className="toolbar">
              <small className="muted">{p.authorIdName} · {fmtDate(p._creationTime)}</small>
              <button className="link no-print" onClick={() => onPrint(p._id)}>Imprimir receta</button>
            </div>
            <ul>
              {p.items.map((it: any, i: number) => (
                <li key={i}>
                  <strong>{it.medication}</strong> {it.dose}, {it.frequency}, {it.duration}{it.route ? ` (${it.route})` : ""}
                </li>
              ))}
            </ul>
            {p.indications && <p className="pre">{p.indications}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Reportes ---------- */

export function ReportsCard({ me, c, data, run, open, setOpen, onPrint }: Props & { onPrint: (id: Id<"reports">) => void }) {
  const create = useMutation(api.reports.create);
  const editable = canWork(me, c, "registrarClinica");
  return (
    <div className="card" id="reportes">
      <div className="toolbar">
        <h3>Reportes</h3>
        {editable && !open && <button onClick={() => setOpen(true)}>+ Subir reporte</button>}
      </div>
      {open && (
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await create({
                caseId: c._id,
                type: f.get("type") as any,
                body: String(f.get("body") ?? ""),
                studyId: (String(f.get("studyId") ?? "") || undefined) as Id<"studies"> | undefined,
              });
              setOpen(false);
            });
          }}
        >
          <div className="row">
            <label>
              Tipo de reporte
              <select name="type" defaultValue="diagnostico">
                {Object.entries(REPORT_TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            {data.studies.length > 0 && (
              <label>
                Estudio relacionado (opcional)
                <select name="studyId" defaultValue="">
                  <option value="">Ninguno</option>
                  {data.studies.map((s: any) => (
                    <option key={s._id} value={s._id}>{STUDY_LABEL[s.type as keyof typeof STUDY_LABEL]}: {s.reason}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label>Texto del reporte<textarea name="body" rows={5} placeholder="Puedes dejarlo vacío y solo adjuntar el video" /></label>
          <p className="muted small">Después de crearlo podrás adjuntar video, fotos o PDF, y enviarlo al manager.</p>
          <div className="row">
            <button className="primary">Crear reporte</button>
            <button type="button" className="link" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </form>
      )}
      {data.reports.length === 0 && !open && <p className="muted">Sin reportes.</p>}
      <ul className="items">
        {[...data.reports].reverse().map((r: any) => (
          <ReportItem key={r._id} me={me} r={r} c={c} media={data.media} editable={editable} run={run} onPrint={onPrint} />
        ))}
      </ul>
    </div>
  );
}

function ReportItem({ me, r, c, media, editable, run, onPrint }: { me: Me; r: any; c: any; media: any[]; editable: boolean; run: Run; onPrint: (id: Id<"reports">) => void }) {
  const update = useMutation(api.reports.update);
  const submit = useMutation(api.reports.submit);
  const review = useMutation(api.reports.review);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const draft = r.status === "borrador" || r.status === "devuelto";
  const canEdit = editable && draft;
  const reviewer = can(me, "revisarReporte");

  return (
    <li className={`report-item ${r.status}`}>
      <div className="toolbar">
        <strong>{REPORT_TYPE_LABEL[r.type as keyof typeof REPORT_TYPE_LABEL]}</strong>
        <span className={`tag ${statusTag(r.status)}`}>{REVIEW_LABEL[r.status as keyof typeof REVIEW_LABEL]}</span>
        <small className="muted">{r.authorName} · {fmtDate(r._creationTime)}</small>
        <button className="link" onClick={() => onPrint(r._id)}>Ver / imprimir</button>
        {canEdit && !editing && <button className="link" onClick={() => setEditing(true)}>Editar</button>}
      </div>
      {r.reviewNote && r.status === "devuelto" && <p className="warn-text">Observaciones del manager: {r.reviewNote}</p>}
      {r.status === "aprobado" && r.reviewedByName && (
        <small className="muted">Aprobó {r.reviewedByName}, {fmtDate(r.reviewedAt)}</small>
      )}
      {editing ? (
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await update({ reportId: r._id, body: String(f.get("body") ?? ""), type: f.get("type") as any });
              setEditing(false);
            });
          }}
        >
          <select name="type" defaultValue={r.type} style={{ width: "auto" }}>
            {Object.entries(REPORT_TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <textarea name="body" rows={5} defaultValue={r.body} />
          <div className="row">
            <button className="primary">Guardar</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      ) : (
        r.body && <p className="pre">{r.body}</p>
      )}
      <Attachments caseId={c._id} media={media} target={{ reportId: r._id }} editable={canEdit} compact />
      {canEdit && (
        <button className="primary" onClick={() => run(() => submit({ reportId: r._id }))}>Enviar al manager</button>
      )}
      {reviewer && (r.status === "en_revision" || r.status === "aprobado") && (
        <div className="row">
          <input placeholder="Observaciones (obligatorio para devolver)" value={note} onChange={(e) => setNote(e.target.value)} />
          {r.status === "en_revision" ? (
            <>
              <button className="primary" onClick={() => run(async () => { await review({ reportId: r._id, decision: "aprobar", note: note || undefined }); setNote(""); })}>Aprobar</button>
              <button onClick={() => run(async () => { await review({ reportId: r._id, decision: "devolver", note }); setNote(""); })}>Devolver al médico</button>
            </>
          ) : (
            <button onClick={() => run(async () => { await review({ reportId: r._id, decision: "reabrir", note: note || undefined }); setNote(""); })}>Reabrir</button>
          )}
        </div>
      )}
    </li>
  );
}
