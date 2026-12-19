import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import {
  CLINICAL_LABEL,
  fmtAge,
  petFull,
  Me,
  PRIORITY_LABEL,
  priorityClass,
  SEX_LABEL,
  SHIFT_LABEL,
} from "./lib";

type Open = (id: Id<"cases">) => void;

const PRIORITY_ORDER = { urgente: 0, alta: 1, normal: 2, baja: 3 } as const;

function timeOf(ms: number) {
  return new Date(ms).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
}

/** Tarjeta de paciente para las listas del médico y del manager. */
export function PatientCard({ c, onOpen }: { c: any; onOpen: Open }) {
  return (
    <button className={`patient-card p-${c.priority}`} onClick={() => onOpen(c._id)}>
      <div className="pc-top">
        <strong>{petFull(c.petName, c.ownerName)}</strong>
        <span className="muted">{c.code}</span>
        <span className="pc-time">{timeOf(c._creationTime)}</span>
      </div>
      <div className="pc-facts">
        {c.species} · {fmtAge({ ageYears: c.ageYears, ageMonths: c.ageMonths, ageApprox: c.ageApprox })} ·{" "}
        {SEX_LABEL[c.sex as keyof typeof SEX_LABEL]} · {c.weightShown ?? "peso s/r"}
      </div>
      <div className="pc-tags">
        <span className="tag status">{CLINICAL_LABEL[c.clinicalStatus as keyof typeof CLINICAL_LABEL]}</span>
        {c.priority !== "normal" && (
          <span className={`tag ${priorityClass(c.priority)}`}>{PRIORITY_LABEL[c.priority as keyof typeof PRIORITY_LABEL]}</span>
        )}
        {c.servicesPendingAuth > 0 && <span className="tag warn">Esperando autorización</span>}
        {c.studiesPending > 0 && <span className="tag warn">{c.studiesPending} estudio(s)</span>}
        <span className="muted small">{c.medicoName ?? "Sin médico"}</span>
      </div>
    </button>
  );
}

/** Página principal del médico. */
export function DoctorHome({ me, onOpen }: { me: Me; onOpen: Open }) {
  const cases = useQuery(api.cases.list, { status: "abierto" }) as any[] | undefined;
  const [filter, setFilter] = useState<string>("activos");
  if (cases === undefined) return <p className="muted">Cargando…</p>;

  const active = cases.filter((c) => c.clinicalStatus !== "entregado");
  const groups: [string, string, (c: any) => boolean][] = [
    ["activos", "Mis pacientes", () => true],
    ["pendiente", "Pendientes", (c) => c.clinicalStatus === "pendiente"],
    ["en_tratamiento", "En tratamiento", (c) => c.clinicalStatus === "en_tratamiento"],
    ["autorizacion", "Esperando autorización", (c) => c.servicesPendingAuth > 0],
    ["hospitalizado", "Hospitalizados", (c) => c.clinicalStatus === "hospitalizado"],
    ["listo", "Listos", (c) => c.clinicalStatus === "listo"],
  ];
  const test = groups.find((g) => g[0] === filter)![2];
  const shown = active
    .filter(test)
    .sort(
      (a, b) =>
        PRIORITY_ORDER[a.priority as keyof typeof PRIORITY_ORDER] - PRIORITY_ORDER[b.priority as keyof typeof PRIORITY_ORDER] ||
        a._creationTime - b._creationTime,
    );

  return (
    <section>
      <div className="home-head">
        <div>
          <h2>Hola, {me.name.split(" ")[0]}</h2>
          <p className="muted">{today()}</p>
        </div>
      </div>
      <div className="tiles">
        {groups.map(([key, label, t]) => (
          <button key={key} className={`tile ${filter === key ? "on" : ""}`} onClick={() => setFilter(key)}>
            <strong>{active.filter(t).length}</strong>
            <span>{label}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="muted">No hay pacientes aquí.</p>
      ) : (
        <div className="cards">{shown.map((c) => <PatientCard key={c._id} c={c} onOpen={onOpen} />)}</div>
      )}
    </section>
  );
}

function today() {
  return new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function elapsed(since: number, now: number) {
  const min = Math.max(0, Math.round((now - since) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min`;
}

/** Página principal del manager: toda la operación de un vistazo. */
export function ManagerHome({ onOpen, onGo }: { onOpen: Open; onGo: (view: "bandeja" | "autorizaciones" | "cases") => void }) {
  const inbox = useQuery(api.cases.inbox, {}) as any;
  const board = useQuery(api.cases.doctorsBoard, {}) as any[] | undefined;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  if (inbox === undefined) return <p className="muted">Cargando…</p>;

  const tiles: [string, number, () => void][] = [
    ["Pacientes del día", inbox.hoy, () => onGo("cases")],
    ["Hospitalizados", inbox.hospitalizados.length, () => onGo("cases")],
    ["En tratamiento", inbox.enTratamiento.length, () => onGo("cases")],
    ["Esperando autorización", inbox.autorizaciones.length, () => onGo("autorizaciones")],
    ["Reportes pendientes", inbox.reports.length, () => onGo("bandeja")],
    ["Listos", inbox.listos.length, () => onGo("cases")],
    ["Emergencias", inbox.emergencias.length, () => onGo("bandeja")],
  ];

  return (
    <section>
      <div className="home-head">
        <div>
          <h2>Operación</h2>
          <p className="muted">{today()}</p>
        </div>
      </div>
      <div className="tiles">
        {tiles.map(([label, n, go]) => (
          <button key={label} className={`tile ${label === "Emergencias" && n ? "alert" : ""} ${n ? "" : "zero"}`} onClick={go}>
            <strong>{n}</strong>
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="card">
        <h3>¿Qué está haciendo cada médico?</h3>
        {!board ? (
          <p className="muted">Cargando…</p>
        ) : board.length === 0 ? (
          <p className="muted">No hay médicos dados de alta. Agrégalos en Usuarios.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Médico</th><th>Paciente actual</th><th>Tiempo</th><th>Siguiente</th><th>Carga</th></tr>
            </thead>
            <tbody>
              {board.map((d) => (
                <tr key={d.userId} onClick={() => d.current && onOpen(d.current._id)}>
                  <td>
                    {d.name}
                    {d.shift && <><br /><small className="muted">{SHIFT_LABEL[d.shift as keyof typeof SHIFT_LABEL]}</small></>}
                  </td>
                  <td>{d.current ? <>{d.current.petName} <small className="muted">{d.current.code}</small></> : <span className="muted">Libre</span>}</td>
                  <td>{d.since ? elapsed(d.since, now) : "—"}</td>
                  <td>
                    {d.next ? (
                      <button className="link" onClick={(e) => { e.stopPropagation(); onOpen(d.next._id); }}>
                        {d.next.petName} <small className="muted">{d.next.code}</small>
                      </button>
                    ) : <span className="muted">—</span>}
                  </td>
                  <td>
                    <small>
                      {d.counts.total} casos · {d.counts.pendientes} pend. · {d.counts.tratamiento} trat. · {d.counts.hospitalizados} hosp.
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {inbox.sinMedico.length > 0 && (
        <div className="card">
          <h3>Sin médico asignado ({inbox.sinMedico.length})</h3>
          <ul className="inbox-list">
            {inbox.sinMedico.map((c: any) => (
              <li key={c._id} onClick={() => onOpen(c._id)}>
                <strong>{c.petName}</strong> <small className="muted">{c.code}</small> · {c.ownerName}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
