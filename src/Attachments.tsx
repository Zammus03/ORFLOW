import { FormEvent, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { errorText, fmtDate } from "./lib";

export type Target = { studyId?: Id<"studies">; externalId?: Id<"externals">; reportId?: Id<"reports"> };

/** Archivos de un caso, estudio, interconsulta o reporte, con subida. */
export function Attachments({
  caseId,
  media,
  target,
  editable,
  compact,
}: {
  caseId: Id<"cases">;
  media: any[];
  target: Target;
  editable: boolean;
  compact?: boolean;
}) {
  const generateUploadUrl = useMutation(api.clinical.generateUploadUrl);
  const saveMedia = useMutation(api.clinical.saveMedia);
  const deleteMedia = useMutation(api.clinical.deleteMedia);
  const fileRef = useRef<HTMLInputElement>(null);
  const [description, setDescription] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mine = media.filter(
    (m) =>
      (m.studyId ?? undefined) === target.studyId &&
      (m.externalId ?? undefined) === target.externalId &&
      (m.reportId ?? undefined) === target.reportId,
  );

  async function upload(e: FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (file) await send(file);
  }

  // Médico, paciente, caso, fecha y hora los registra el sistema solo.
  async function send(file: File) {
    setError(null);
    setProgress(`Subiendo ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)…`);
    try {
      const url = await generateUploadUrl({ caseId, target });
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
      if (!res.ok) throw new Error("No se pudo subir el archivo. Revisa tu conexión e intenta otra vez.");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      await saveMedia({ caseId, storageId, description, target });
      setDescription("");
      if (fileRef.current) fileRef.current.value = "";
    } catch (err) {
      setError(errorText(err));
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className={compact ? "attachments compact" : "attachments"}>
      {mine.length > 0 && (
        <div className="media">
          {mine.map((m) => (
            <figure key={m._id}>
              {m.url && m.contentType.startsWith("video/") ? (
                <video src={m.url} controls preload="metadata" />
              ) : m.url && m.contentType.startsWith("image/") ? (
                <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt={m.description} /></a>
              ) : m.url ? (
                <a className="pdf" href={m.url} target="_blank" rel="noreferrer">📄 Abrir PDF</a>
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
                        deleteMedia({ mediaId: m._id }).catch((e) => setError(errorText(e)));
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
      )}
      {editable && (
        <form className="row" onSubmit={upload}>
          <label className="record-btn">
            🎥 Grabar video
            <input
              type="file"
              accept="video/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void send(f);
                e.target.value = "";
              }}
            />
          </label>
          <label className="record-btn">
            📷 Tomar foto
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void send(f);
                e.target.value = "";
              }}
            />
          </label>
          <input ref={fileRef} type="file" accept="video/*,image/*,application/pdf" />
          <input placeholder="Descripción (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} />
          <button disabled={!!progress}>Adjuntar</button>
        </form>
      )}
      {progress && <p className="muted small">{progress}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
