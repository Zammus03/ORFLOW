import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { EXAM_FIELDS, HISTORY_FIELDS, REPORT_LABEL } from "./clinicalFields";
import { AUTH_LABEL, fmtAge, fmtDate } from "./lib";

/** Reporte del caso listo para imprimir o guardar como PDF desde el navegador. */
export function Report({ caseId, onBack }: { caseId: Id<"cases">; onBack: () => void }) {
  const data = useQuery(api.cases.get, { caseId }) as any;
  if (data === undefined) return <p className="muted">Cargando…</p>;
  const { case: c, pet, owner, services, comments, media } = data;
  const h = c.history ?? {};
  const x = c.exam ?? {};
  const status: keyof typeof REPORT_LABEL = c.reportStatus ?? "borrador";

  return (
    <article className="report">
      <div className="no-print toolbar">
        <button className="link" onClick={onBack}>← Volver al caso</button>
        <button className="primary" onClick={() => window.print()}>Imprimir / guardar PDF</button>
      </div>
      <header>
        <h1>Reporte clínico · Caso #{c.folio}</h1>
        <p>
          {REPORT_LABEL[status]}
          {status === "aprobado" && c.reportReviewedByName && ` por ${c.reportReviewedByName}, ${fmtDate(c.reportReviewedAt)}`}
        </p>
        {status !== "aprobado" && <p className="warn-text">Borrador: no compartir con el propietario hasta que gerencia lo apruebe.</p>}
      </header>

      <section className="two">
        <div>
          <h2>Paciente</h2>
          <p><strong>{pet?.name}</strong> · {pet?.species}{pet?.breed ? ` · ${pet.breed}` : ""}</p>
          <p>{pet && fmtAge(pet)}</p>
          <p>Microchip: {pet?.microchip === "si" ? `Sí${pet.microchipNumber ? ` (${pet.microchipNumber})` : ""}` : pet?.microchip === "no" ? "No" : "No se sabe"}</p>
        </div>
        <div>
          <h2>Propietario</h2>
          <p>{owner?.name}</p>
          <p>{[owner?.phone, owner?.email].filter(Boolean).join(" · ")}</p>
          <p>Médico: {c.medicoName ?? "Sin asignar"} · Ingreso: {fmtDate(c._creationTime)}</p>
        </div>
      </section>

      <section>
        <h2>Motivo de consulta</h2>
        <p>{c.reason}</p>
      </section>

      <section>
        <h2>Anamnesis</h2>
        <dl>
          {HISTORY_FIELDS.filter(([k]) => h[k]).map(([k, label]) => (
            <div key={k}><dt>{label}</dt><dd className="pre">{h[k]}</dd></div>
          ))}
          {c.anamnesis && <div><dt>Notas generales</dt><dd className="pre">{c.anamnesis}</dd></div>}
        </dl>
      </section>

      <section>
        <h2>Examen físico</h2>
        <dl>
          {EXAM_FIELDS.filter(([k]) => x[k]).map(([k, label]) => (
            <div key={k}><dt>{label}</dt><dd className="pre">{x[k]}</dd></div>
          ))}
        </dl>
      </section>

      {services.length > 0 && (
        <section>
          <h2>Servicios y procedimientos</h2>
          <table>
            <thead><tr><th>Servicio</th><th>Autorización</th><th>Realizado</th></tr></thead>
            <tbody>
              {services.map((s: any) => (
                <tr key={s._id}>
                  <td>{s.name}</td>
                  <td>{AUTH_LABEL[s.authorization as keyof typeof AUTH_LABEL]}</td>
                  <td>{s.performed ? `Sí, ${fmtDate(s.performedAt)}` : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {comments.length > 0 && (
        <section>
          <h2>Notas de evolución</h2>
          {comments.map((m: any) => (
            <p key={m._id}>
              <small>{fmtDate(m._creationTime)} · {m.userName}</small>
              <br />
              <span className="pre">{m.text}</span>
            </p>
          ))}
        </section>
      )}

      {media.length > 0 && (
        <section>
          <h2>Videos y fotos</h2>
          <ul>
            {media.map((m: any) => (
              <li key={m._id}>
                {m.contentType.startsWith("video/") ? "Video" : "Foto"}: {m.description || "sin descripción"} ({fmtDate(m._creationTime)})
                {m.url && <> · <a className="no-print" href={m.url} target="_blank" rel="noreferrer">abrir</a></>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
