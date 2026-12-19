import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { BarList, ColumnChart } from "./charts";
import { AUTH_LABEL, fmtDate, REVIEW_LABEL } from "./lib";

const RANGES = [7, 30, 90] as const;

/** Dashboard administrativo: la operación completa en números. */
export function AdminDashboard() {
  const [days, setDays] = useState<number>(30);
  const s = useQuery(api.admin.stats, { days }) as any;

  return (
    <section>
      <div className="toolbar">
        <h2>Estadísticas</h2>
        <div className="chips">
          {RANGES.map((d) => (
            <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>Últimos {d} días</button>
          ))}
        </div>
      </div>
      {s === undefined ? (
        <p className="muted">Cargando…</p>
      ) : (
        <>
          <div className="tiles">
            <Stat n={s.totalCases} label={`Pacientes en ${s.days} días`} />
            <Stat n={s.openCases} label="Casos abiertos" />
            <Stat n={s.closedCases} label="Casos cerrados" />
            <Stat n={s.avgHoursToReady === null ? "—" : `${s.avgHoursToReady} h`} label={`Tiempo promedio a "listo" (${s.readyCount} casos)`} />
            <Stat n={s.hospitalizedNow} label="Hospitalizados ahora" />
            <Stat n={s.hospitalizedInRange} label="Hospitalizaciones en el periodo" />
          </div>
          <div className="card">
            <ColumnChart
              label="Pacientes por día"
              valueLabel="pacientes"
              data={s.perDay.map((d: any) => ({ key: d.day, label: d.day.slice(5).replace("-", "/"), n: d.n }))}
            />
          </div>
          <div className="grid2">
            <div className="card"><BarList label="Pacientes por médico" valueLabel="pacientes" data={s.perDoctor.map((d: any) => ({ label: d.name, n: d.n }))} /></div>
            <div className="card">
              <h3>Autorizaciones</h3>
              <CountTable counts={s.authorizations} labels={AUTH_LABEL} empty="Sin autorizaciones en el periodo." />
              <h3>Reportes</h3>
              <CountTable counts={s.reports} labels={REVIEW_LABEL} empty="Sin reportes en el periodo." />
              <p className="muted small">Enviados al propietario: {s.reportsSent}</p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function Stat({ n, label }: { n: number | string; label: string }) {
  return (
    <div className="tile">
      <strong>{n}</strong>
      <span>{label}</span>
    </div>
  );
}

function CountTable({ counts, labels, empty }: { counts: Record<string, number>; labels: Record<string, string>; empty: string }) {
  const entries = Object.entries(counts);
  if (!entries.length) return <p className="muted">{empty}</p>;
  return (
    <table className="compact">
      <tbody>
        {entries.map(([k, n]) => <tr key={k}><td>{labels[k] ?? k}</td><td>{n}</td></tr>)}
      </tbody>
    </table>
  );
}

/** Auditoría: quién hizo qué, sobre qué paciente y cuándo. */
export function Audit({ onOpenCase }: { onOpenCase: (id: Id<"cases">) => void }) {
  const [days, setDays] = useState(7);
  const [userId, setUserId] = useState<string>("");
  const [text, setText] = useState("");
  const people = useQuery(api.admin.people, {}) as { userId: Id<"users">; name: string }[] | undefined;
  const rows = useQuery(api.admin.audit, {
    days,
    userId: (userId || undefined) as Id<"users"> | undefined,
    text: text || undefined,
  }) as any[] | undefined;

  return (
    <section>
      <div className="toolbar">
        <h2>Auditoría</h2>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: "auto" }}>
          <option value={1}>Hoy y ayer</option>
          <option value={7}>Últimos 7 días</option>
          <option value={30}>Últimos 30 días</option>
          <option value={90}>Últimos 90 días</option>
        </select>
        <select value={userId} onChange={(e) => setUserId(e.target.value)} style={{ width: "auto" }}>
          <option value="">Todas las personas</option>
          {people?.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
        </select>
        <input placeholder="Buscar paciente o acción" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {rows === undefined ? (
        <p className="muted">Cargando…</p>
      ) : rows.length === 0 ? (
        <p className="muted">Sin acciones con esos filtros.</p>
      ) : (
        <table>
          <thead><tr><th>Cuándo</th><th>Quién</th><th>Qué hizo</th><th>Paciente</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r._id} onClick={() => r.caseId && onOpenCase(r.caseId)} className={r.caseId ? "" : "plain"}>
                <td><small>{fmtDate(r.at)}</small></td>
                <td>{r.who}</td>
                <td>{r.what}{r.admin && <span className="tag">usuarios</span>}</td>
                <td>{r.patient || <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">Se muestran hasta 500 acciones. Nada de esto se puede borrar desde la app.</p>
    </section>
  );
}
