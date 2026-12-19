import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { errorText, fmtDate, REPORT_TYPE_LABEL, REVIEW_LABEL } from "./lib";

/**
 * Revisión del manager: video a la izquierda, texto del médico al centro y
 * mensaje para el propietario a la derecha. Nada se envía solo.
 */
export function ReportReview({
  caseId,
  reportId,
  onBack,
  onOpenCase,
  onPrint,
}: {
  caseId: Id<"cases">;
  reportId: Id<"reports">;
  onBack: () => void;
  onOpenCase: () => void;
  onPrint: () => void;
}) {
  const data = useQuery(api.cases.get, { caseId }) as any;
  const edit = useMutation(api.reports.managerEdit);
  const review = useMutation(api.reports.review);
  const markSent = useMutation(api.reports.markSent);
  const r = data?.reports.find((x: any) => x._id === reportId);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (r) {
      setBody(r.body);
      setMessage(r.ownerMessage ?? defaultMessage(data, r));
    }
    // Solo al cargar este reporte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r?._id]);

  if (data === undefined) return <p className="muted">Cargando…</p>;
  if (!r) return <p className="muted">El reporte ya no existe.</p>;
  const files = data.media.filter((m: any) => m.reportId === r._id);
  const inReview = r.status === "en_revision";

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setError(null);
    setSaved(null);
    try {
      await fn();
      if (ok) setSaved(ok);
    } catch (e) {
      setError(errorText(e));
    }
  }
  const save = () => edit({ reportId, ownerMessage: message, ...(inReview ? { body } : {}) });

  return (
    <section>
      <div className="toolbar">
        <button className="link" onClick={onBack}>← Volver</button>
        <h2>
          {REPORT_TYPE_LABEL[r.type as keyof typeof REPORT_TYPE_LABEL]} · {data.pet?.name}{" "}
          <small className="muted">{data.case.code}</small>
        </h2>
        <span className="tag">{REVIEW_LABEL[r.status as keyof typeof REVIEW_LABEL]}</span>
        {r.sentAt && <span className="tag ok">Enviado {fmtDate(r.sentAt)}</span>}
        <button className="link" onClick={onOpenCase}>Abrir caso</button>
        <button className="link" onClick={onPrint}>Imprimir / PDF</button>
      </div>
      <p className="muted small">{r.authorName} · {fmtDate(r._creationTime)} · Propietario: {data.owner?.name}{data.owner?.phone ? ` · ${data.owner.phone}` : ""}</p>

      <div className="review">
        <div className="card">
          <h3>Video y archivos</h3>
          {files.length === 0 && <p className="muted">Sin archivos.</p>}
          {files.map((m: any) => (
            <figure key={m._id}>
              {m.contentType.startsWith("video/") ? (
                <video src={m.url} controls preload="metadata" />
              ) : m.contentType.startsWith("image/") ? (
                <img src={m.url} alt={m.description} />
              ) : (
                <a href={m.url} target="_blank" rel="noreferrer">📄 Abrir PDF</a>
              )}
              {m.description && <figcaption>{m.description}</figcaption>}
            </figure>
          ))}
        </div>

        <div className="card">
          <h3>Reporte del médico</h3>
          {inReview ? (
            <textarea rows={14} value={body} onChange={(e) => setBody(e.target.value)} />
          ) : (
            <p className="pre">{r.body || <span className="muted">Sin texto.</span>}</p>
          )}
          <p className="muted small">La transcripción y el borrador con IA llegarán aquí más adelante.</p>
        </div>

        <div className="card">
          <h3>Mensaje para el propietario</h3>
          <textarea rows={14} value={message} onChange={(e) => setMessage(e.target.value)} disabled={!!r.sentAt} />
          <div className="row">
            <button disabled title="Disponible cuando activemos la IA">Traducir al inglés</button>
            <button
              onClick={() =>
                run(async () => {
                  await navigator.clipboard.writeText(message);
                }, "Mensaje copiado. Pégalo en WhatsApp o en el correo.")
              }
            >
              Copiar mensaje
            </button>
          </div>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {saved && <p className="ok">{saved}</p>}

      <div className="card review-actions">
        {!r.sentAt && <button onClick={() => run(save, "Cambios guardados.")}>Guardar cambios</button>}
        {inReview && (
          <>
            <input placeholder="Observaciones para el médico (obligatorio para devolver)" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="primary" onClick={() => run(async () => { await save(); await review({ reportId, decision: "aprobar", note: note || undefined }); }, "Reporte aprobado.")}>
              Aprobar
            </button>
            <button onClick={() => run(async () => { await save(); await review({ reportId, decision: "devolver", note }); }, "Devuelto al médico.")}>
              Devolver al médico
            </button>
          </>
        )}
        {r.status === "aprobado" && !r.sentAt && (
          <button className="primary" onClick={() => run(async () => { await save(); await markSent({ reportId }); }, "Registrado como enviado.")}>
            Ya lo envié al propietario
          </button>
        )}
      </div>
    </section>
  );
}

function defaultMessage(data: any, r: any) {
  const owner = data.owner?.name?.split(" ")[0] ?? "";
  return `Hola ${owner}, le compartimos el reporte de ${data.pet?.name ?? "su mascota"} (caso ${data.case.code}).\n\n${r.body}\n\nCualquier duda estamos para servirle.\nDr. Vet Pet Emergency Hospital`;
}
