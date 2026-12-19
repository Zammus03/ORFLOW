import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { EXAM_FIELDS, HISTORY_FIELDS } from "./clinicalFields";
import {
  AUTH_LABEL,
  CLINICAL_LABEL,
  EXTERNAL_STATUS_LABEL,
  fmtAge,
  fmtDate,
  PRIORITY_LABEL,
  REPORT_TYPE_LABEL,
  REVIEW_LABEL,
  SEX_LABEL,
  STUDY_LABEL,
  STUDY_STATUS_LABEL,
  SURGERY_STATUS_LABEL,
} from "./lib";

/**
 * Para imprimir o guardar como PDF desde el navegador: un reporte suelto (lo
 * que se comparte con el propietario) o el expediente completo del caso.
 */
export function Report({
  caseId,
  reportId,
  prescriptionId,
  mode,
  onBack,
}: {
  caseId: Id<"cases">;
  reportId?: Id<"reports">;
  prescriptionId?: Id<"prescriptions">;
  mode?: "anamnesis";
  onBack: () => void;
}) {
  const data = useQuery(api.cases.get, { caseId }) as any;
  if (data === undefined) return <p className="muted">Cargando…</p>;
  const { case: c, media } = data;
  const report = reportId ? data.reports.find((r: any) => r._id === reportId) : null;
  const prescription = prescriptionId ? data.prescriptions.find((p: any) => p._id === prescriptionId) : null;

  if (prescription || mode === "anamnesis") {
    return (
      <article className="report print-sheet">
        <div className="no-print toolbar">
          <button className="link" onClick={onBack}>← Volver al caso</button>
          <button className="primary" onClick={() => window.print()}>Imprimir / guardar PDF</button>
        </div>
        <ClinicHeader
          title={prescription ? "Receta médica / Prescription" : "Anamnesis médica / Medical history"}
          code={c.code}
          date={prescription ? prescription._creationTime : c._creationTime}
        />
        <PatientBlock data={data} />
        {prescription ? <PrescriptionSheet p={prescription} /> : <AnamnesisSheet c={c} />}
        <div className="signature">
          {prescription ? prescription.authorIdName : c.medicoName ?? "Médico veterinario"}
          <br />
          <small>Médico veterinario</small>
        </div>
      </article>
    );
  }

  return (
    <article className="report">
      <div className="no-print toolbar">
        <button className="link" onClick={onBack}>← Volver al caso</button>
        <button className="primary" onClick={() => window.print()}>Imprimir / guardar PDF</button>
      </div>
      {report ? (
        <>
          <header>
            <h1>{REPORT_TYPE_LABEL[report.type as keyof typeof REPORT_TYPE_LABEL]} · {c.code}</h1>
            <p>
              {report.authorName}, {fmtDate(report._creationTime)} ·{" "}
              {REVIEW_LABEL[report.status as keyof typeof REVIEW_LABEL]}
              {report.status === "aprobado" && report.reviewedByName && ` por ${report.reviewedByName}`}
            </p>
            {report.status !== "aprobado" && (
              <p className="warn-text">Borrador: no compartir con el propietario hasta que el manager lo apruebe.</p>
            )}
          </header>
          <PatientBlock data={data} />
          {report.body && <section><h2>Reporte</h2><p className="pre">{report.body}</p></section>}
          <FileList media={media.filter((m: any) => m.reportId === report._id)} />
        </>
      ) : (
        <>
          <header>
            <h1>Expediente clínico · {c.code}</h1>
            <p>
              Estado: {CLINICAL_LABEL[c.clinicalStatus as keyof typeof CLINICAL_LABEL]} · Prioridad{" "}
              {PRIORITY_LABEL[c.priority as keyof typeof PRIORITY_LABEL].toLowerCase()} · Ingreso {fmtDate(c._creationTime)}
            </p>
            <p className="warn-text">Documento interno. Al propietario se le comparten los reportes aprobados.</p>
          </header>
          <PatientBlock data={data} />
          <FullRecord data={data} />
        </>
      )}
    </article>
  );
}

/** Encabezado de las hojas que se le dan al propietario. */
function ClinicHeader({ title, code, date }: { title: string; code: string; date: number }) {
  return (
    <header className="sheet-head">
      <div>
        <strong>Dr. Vet Pet Emergency Hospital</strong>
        <br />
        <small>Tijuana, B.C. · Abierto 24/7 · +52 664 906 2288</small>
      </div>
      <div style={{ textAlign: "right" }}>
        <h1>{title}</h1>
        <small>{code} · {fmtDate(date)}</small>
      </div>
    </header>
  );
}

function PrescriptionSheet({ p }: { p: any }) {
  return (
    <section>
      <h2>Medicamentos / Medications</h2>
      <table className="rx-table">
        <thead>
          <tr><th>Medicamento</th><th>Dosis</th><th>Cada cuánto</th><th>Por cuánto tiempo</th><th>Vía</th></tr>
        </thead>
        <tbody>
          {p.items.map((it: any, i: number) => (
            <tr key={i}>
              <td><strong>{it.medication}</strong></td>
              <td>{it.dose}</td>
              <td>{it.frequency}</td>
              <td>{it.duration}</td>
              <td>{it.route ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.indications && (
        <>
          <h2>Indicaciones / Instructions</h2>
          <p className="pre">{p.indications}</p>
        </>
      )}
    </section>
  );
}

function AnamnesisSheet({ c }: { c: any }) {
  const h = c.history ?? {};
  const x = c.exam ?? {};
  return (
    <>
      <section>
        <h2>Motivo de consulta</h2>
        <p className="pre">{c.reason}</p>
        {c.onlyConsult && <p><strong>Atención:</strong> solo consulta.</p>}
      </section>
      {HISTORY_FIELDS.some(([k]) => h[k]) && (
        <section>
          <h2>Anamnesis</h2>
          <dl>
            {HISTORY_FIELDS.filter(([k]) => h[k]).map(([k, label]) => (
              <div key={k}><dt>{label}</dt><dd className="pre">{h[k]}</dd></div>
            ))}
          </dl>
        </section>
      )}
      {EXAM_FIELDS.some(([k]) => x[k]) && (
        <section>
          <h2>Examen físico</h2>
          <dl>
            {EXAM_FIELDS.filter(([k]) => x[k]).map(([k, label]) => (
              <div key={k}><dt>{label}</dt><dd className="pre">{x[k]}</dd></div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
}

function PatientBlock({ data }: { data: any }) {
  const { case: c, pet, owner } = data;
  return (
    <section className="two">
      <div>
        <h2>Paciente</h2>
        <p><strong>{pet?.name}</strong> · {pet?.species}{pet?.breed ? ` · ${pet.breed}` : ""} · {SEX_LABEL[(pet?.sex ?? "desconocido") as keyof typeof SEX_LABEL]}</p>
        <p>{pet && fmtAge(pet)} · Peso: {c.weight ?? c.exam?.peso ?? "sin registrar"}</p>
      </div>
      <div>
        <h2>Propietario</h2>
        <p>{owner?.name}</p>
        <p>{[owner?.phone, owner?.email].filter(Boolean).join(" · ")}</p>
        <p>Médico: {c.medicoName ?? "Sin asignar"}</p>
      </div>
    </section>
  );
}

function FileList({ media }: { media: any[] }) {
  if (!media.length) return null;
  return (
    <section>
      <h2>Archivos</h2>
      <ul>
        {media.map((m: any) => (
          <li key={m._id}>
            {m.contentType.startsWith("video/") ? "Video" : m.contentType.startsWith("image/") ? "Foto" : "PDF"}:{" "}
            {m.description || "sin descripción"} ({fmtDate(m._creationTime)})
            {m.url && <> · <a className="no-print" href={m.url} target="_blank" rel="noreferrer">abrir</a></>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FullRecord({ data }: { data: any }) {
  const { case: c, services, comments, studies, externals, prescriptions, reports, media } = data;
  const h = c.history ?? {};
  const x = c.exam ?? {};
  return (
    <>
      <section>
        <h2>Información de San Diego</h2>
        <dl>
          <div><dt>Motivo de consulta</dt><dd className="pre">{c.reason}</dd></div>
          {c.anamnesis && <div><dt>Anamnesis</dt><dd className="pre">{c.anamnesis}</dd></div>}
          {c.sdComments && <div><dt>Comentarios del médico de San Diego</dt><dd className="pre">{c.sdComments}</dd></div>}
          {c.sdInfo && <div><dt>Información relevante</dt><dd className="pre">{c.sdInfo}</dd></div>}
        </dl>
      </section>

      {HISTORY_FIELDS.some(([k]) => h[k]) && (
        <section>
          <h2>Anamnesis del médico</h2>
          <dl>
            {HISTORY_FIELDS.filter(([k]) => h[k]).map(([k, label]) => (
              <div key={k}><dt>{label}</dt><dd className="pre">{h[k]}</dd></div>
            ))}
          </dl>
        </section>
      )}

      {EXAM_FIELDS.some(([k]) => x[k]) && (
        <section>
          <h2>Examen físico</h2>
          <dl>
            {EXAM_FIELDS.filter(([k]) => x[k]).map(([k, label]) => (
              <div key={k}><dt>{label}</dt><dd className="pre">{x[k]}</dd></div>
            ))}
          </dl>
        </section>
      )}

      {c.onlyConsult && (
        <section>
          <h2>Atención</h2>
          <p>Fue solo consulta: no necesitó estudios, tratamientos ni cirugía.</p>
        </section>
      )}

      {(data.surgeries ?? []).length > 0 && (
        <section>
          <h2>Cirugía</h2>
          {data.surgeries.map((s: any) => (
            <p key={s._id}>
              <strong>{s.procedure}</strong> ({SURGERY_STATUS_LABEL[s.status as keyof typeof SURGERY_STATUS_LABEL]}
              {s.scheduledFor ? `, ${s.scheduledFor}` : ""}{s.surgeonIdName ? `, cirujano ${s.surgeonIdName}` : ""})
              {s.notes && <><br /><span className="pre">{s.notes}</span></>}
              {s.result && <><br /><span className="pre">Resultado: {s.result}</span></>}
            </p>
          ))}
        </section>
      )}

      {studies.length > 0 && (
        <section>
          <h2>Estudios</h2>
          {studies.map((s: any) => (
            <p key={s._id}>
              <strong>{STUDY_LABEL[s.type as keyof typeof STUDY_LABEL]}</strong> ({STUDY_STATUS_LABEL[s.status as keyof typeof STUDY_STATUS_LABEL]}, {fmtDate(s._creationTime)}, pidió {s.requestedByName}): {s.reason}
              {s.result && <><br /><span className="pre">Resultado: {s.result}</span></>}
            </p>
          ))}
        </section>
      )}

      {externals.length > 0 && (
        <section>
          <h2>Servicios externos e interconsultas</h2>
          {externals.map((e: any) => (
            <p key={e._id}>
              <strong>{e.service}</strong>{e.provider ? ` con ${e.provider}` : ""} ({EXTERNAL_STATUS_LABEL[e.status as keyof typeof EXTERNAL_STATUS_LABEL]}): {e.reason}
              {e.result && <><br /><span className="pre">Resultado: {e.result}</span></>}
            </p>
          ))}
        </section>
      )}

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

      {prescriptions.length > 0 && (
        <section>
          <h2>Recetas</h2>
          {prescriptions.map((p: any) => (
            <div key={p._id}>
              <small>{fmtDate(p._creationTime)} · {p.authorIdName}</small>
              <ul>
                {p.items.map((it: any, i: number) => (
                  <li key={i}>{it.medication} {it.dose}, {it.frequency}, {it.duration}{it.route ? ` (${it.route})` : ""}</li>
                ))}
              </ul>
              {p.indications && <p className="pre">{p.indications}</p>}
            </div>
          ))}
        </section>
      )}

      {reports.length > 0 && (
        <section>
          <h2>Reportes</h2>
          {reports.map((r: any) => (
            <p key={r._id}>
              <strong>{REPORT_TYPE_LABEL[r.type as keyof typeof REPORT_TYPE_LABEL]}</strong> · {r.authorName}, {fmtDate(r._creationTime)} · {REVIEW_LABEL[r.status as keyof typeof REVIEW_LABEL]}
              {r.body && <><br /><span className="pre">{r.body}</span></>}
            </p>
          ))}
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

      <FileList media={media} />
    </>
  );
}
