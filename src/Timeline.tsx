import { fmtDate } from "./lib";

const MILESTONES = [
  ["llegada", "Llegó"],
  ["asignado", "Asignado"],
  ["consulta", "Consulta"],
  ["estudio", "Estudio"],
  ["diagnostico", "Diagnóstico"],
  ["tratamiento", "Tratamiento"],
  ["cirugia", "Cirugía"],
  ["reporte", "Reporte"],
  ["autorizacion", "Autorización"],
  ["listo", "Listo"],
  ["regreso", "Regreso"],
] as const;

/** Línea de actividad: qué hitos ya pasaron y cuándo. */
export function Timeline({ events }: { events: any[] }) {
  const first = new Map<string, any>();
  for (const e of events) if (e.kind && !first.has(e.kind)) first.set(e.kind, e);
  return (
    <div className="card">
      <h3>Actividad</h3>
      <ol className="timeline">
        {MILESTONES.map(([kind, label]) => {
          const e = first.get(kind);
          return (
            <li key={kind} className={e ? "done" : ""} title={e ? `${e.userName}: ${e.action}` : "Todavía no"}>
              <span className="dot" />
              <span className="tl-label">{label}</span>
              <small className="muted">{e ? fmtDate(e._creationTime) : ""}</small>
            </li>
          );
        })}
      </ol>
      {first.has("hospitalizacion") && (
        <p className="muted small">Hospitalizado desde {fmtDate(first.get("hospitalizacion")._creationTime)}.</p>
      )}
      <details>
        <summary>Ver todo el historial ({events.length})</summary>
        <ul className="history">
          {[...events].reverse().map((ev: any) => (
            <li key={ev._id}>
              <small className="muted">{fmtDate(ev._creationTime)}</small> {ev.userName}: {ev.action}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
