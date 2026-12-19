import { FormEvent, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { EXAM_FIELDS, HISTORY_FIELDS, REPORT_LABEL } from "./clinicalFields";
import { can, fmtDate, Me } from "./lib";

type Run = (fn: () => Promise<unknown>) => Promise<void>;

/** ¿Puede esta persona escribir la parte clínica de este caso? */
export function canEditClinical(me: Me, c: any) {
  if (!can(me, "registrarClinica")) return false;
  if (me.role === "medico" && c.medicoId !== me.userId) return false;
  return c.reportStatus !== "aprobado";
}

function fromForm(form: HTMLFormElement, keys: readonly string[]) {
  const f = new FormData(form);
  return Object.fromEntries(keys.map((k) => [k, String(f.get(k) ?? "")]));
}

export function HistoryCard({ me, c, run }: { me: Me; c: any; run: Run }) {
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
      await save({ caseId: c._id, history: values, anamnesis: String(new FormData(form).get("anamnesis") ?? "") });
      setEditing(false);
    });
  }

  return (
    <div className="card">
      <div className="toolbar">
        <h3>Anamnesis</h3>
        {editable && !editing && <button onClick={() => setEditing(true)}>{filled.length ? "Editar" : "Llenar"}</button>}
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
          <label>
            Notas generales de la anamnesis
            <textarea name="anamnesis" rows={3} defaultValue={c.anamnesis ?? ""} />
          </label>
          <div className="row">
            <button className="primary">Guardar anamnesis</button>
            <button type="button" className="link" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      ) : filled.length || c.anamnesis ? (
        <dl>
          {filled.map(([k, label]) => (
            <div key={k}><dt>{label}</dt><dd className="pre">{h[k]}</dd></div>
          ))}
          {c.anamnesis && <div><dt>Notas generales</dt><dd className="pre">{c.anamnesis}</dd></div>}
        </dl>
      ) : (
        <p className="muted">Sin anamnesis todavía.</p>
      )}
    </div>
  );
}

export function ExamCard({ me, c, run }: { me: Me; c: any; run: Run }) {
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

export function MediaCard({ me, c, media, run }: { me: Me; c: any; media: any[]; run: Run }) {
  const generateUploadUrl = useMutation(api.clinical.generateUploadUrl);
  const saveMedia = useMutation(api.clinical.saveMedia);
  const deleteMedia = useMutation(api.clinical.deleteMedia);
  const editable = canEditClinical(me, c);
  const fileRef = useRef<HTMLInputElement>(null);
  const [description, setDescription] = useState("");
  const [progress, setProgress] = useState<string | null>(null);

  async function upload(e: FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setProgress(`Subiendo ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)…`);
    await run(async () => {
      try {
        const url = await generateUploadUrl({ caseId: c._id });
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
        if (!res.ok) throw new Error("No se pudo subir el archivo. Revisa tu conexión e intenta otra vez.");
        const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
        await saveMedia({ caseId: c._id, storageId, description });
        setDescription("");
        if (fileRef.current) fileRef.current.value = "";
      } finally {
        setProgress(null);
      }
    });
  }

  return (
    <div className="card">
      <h3>Videos y fotos</h3>
      {media.length === 0 && <p className="muted">Sin videos todavía.</p>}
      <div className="media">
        {media.map((m) => (
          <figure key={m._id}>
            {m.url && m.contentType.startsWith("video/") ? (
              <video src={m.url} controls preload="metadata" />
            ) : m.url ? (
              <img src={m.url} alt={m.description} />
            ) : null}
            <figcaption>
              {m.description || <span className="muted">Sin descripción</span>}
              <br />
              <small className="muted">{m.uploadedByName} · {fmtDate(m._creationTime)}</small>
              {editable && (
                <button
                  className="link danger"
                  onClick={() => {
                    if (window.confirm("¿Borrar este archivo? No se puede recuperar.")) {
                      void run(() => deleteMedia({ mediaId: m._id }));
                    }
                  }}
                >
                  Borrar
                </button>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
      {editable && (
        <form className="row" onSubmit={upload}>
          <input ref={fileRef} type="file" accept="video/*,image/*" capture="environment" />
          <input placeholder="¿Qué se ve? (ej. marcha, ultrasonido)" value={description} onChange={(e) => setDescription(e.target.value)} />
          <button disabled={!!progress}>Subir</button>
        </form>
      )}
      {progress && <p className="muted">{progress}</p>}
    </div>
  );
}

export function ReportBar({ me, c, run, onOpenReport }: { me: Me; c: any; run: Run; onOpenReport: () => void }) {
  const submit = useMutation(api.clinical.submitReport);
  const review = useMutation(api.clinical.reviewReport);
  const status: keyof typeof REPORT_LABEL = c.reportStatus ?? "borrador";
  const [note, setNote] = useState("");
  const reviewer = can(me, "revisarReporte");

  return (
    <div className={`card report-bar ${status}`}>
      <div className="toolbar">
        <strong>{REPORT_LABEL[status]}</strong>
        {c.reportReviewedByName && (
          <small className="muted">
            {status === "aprobado" ? "Aprobó" : "Última revisión"}: {c.reportReviewedByName}, {fmtDate(c.reportReviewedAt)}
          </small>
        )}
        <button onClick={onOpenReport}>Ver reporte</button>
        {status === "borrador" && canEditClinical(me, c) && (
          <button className="primary" onClick={() => run(() => submit({ caseId: c._id }))}>Enviar a revisión</button>
        )}
      </div>
      {c.reportReviewNote && status !== "aprobado" && (
        <p className="warn-text">Observaciones de gerencia: {c.reportReviewNote}</p>
      )}
      {reviewer && status !== "borrador" && (
        <div className="row">
          <input placeholder="Observaciones (obligatorio para devolver)" value={note} onChange={(e) => setNote(e.target.value)} />
          {status === "en_revision" && (
            <>
              <button className="primary" onClick={() => run(async () => { await review({ caseId: c._id, decision: "aprobar", note: note || undefined }); setNote(""); })}>
                Aprobar
              </button>
              <button onClick={() => run(async () => { await review({ caseId: c._id, decision: "devolver", note }); setNote(""); })}>
                Devolver al médico
              </button>
            </>
          )}
          {status === "aprobado" && (
            <button onClick={() => run(async () => { await review({ caseId: c._id, decision: "reabrir", note: note || undefined }); setNote(""); })}>
              Reabrir para corregir
            </button>
          )}
        </div>
      )}
    </div>
  );
}

