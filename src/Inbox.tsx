import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { can, CLINICAL_LABEL, fmtDate, Me, PRIORITY_LABEL, priorityClass, REPORT_TYPE_LABEL } from "./lib";

type Brief = {
  _id: Id<"cases">;
  code: string;
  petName: string;
  ownerName: string;
  medicoName: string | null;
  priority: keyof typeof PRIORITY_LABEL;
  clinicalStatus: keyof typeof CLINICAL_LABEL;
  count?: number;
};

/** Bandeja centralizada: lo que espera algo, en lugar de buscarlo en WhatsApp. */
export function Inbox({ me, onOpen }: { me: Me; onOpen: (id: Id<"cases">) => void }) {
  const data = useQuery(api.cases.inbox, {}) as any;
  if (data === undefined) return <p className="muted">Cargando…</p>;
  const manager = can(me, "revisarReporte");

  const tiles: [string, number, string][] = [
    ...(manager ? ([["Reportes por revisar", data.reports.length, "reportes"]] as [string, number, string][]) : []),
    ["Autorizaciones pendientes", data.autorizaciones.length, "autorizaciones"],
    ["Necesitan estudios", data.estudios.length, "estudios"],
    ["Pendientes de atender", data.pendientes.length, "pendientes"],
    ["En tratamiento", data.enTratamiento.length, "tratamiento"],
    ["Hospitalizados", data.hospitalizados.length, "hospitalizados"],
    ["Listos", data.listos.length, "listos"],
    ...(manager ? ([["Sin médico asignado", data.sinMedico.length, "sinmedico"]] as [string, number, string][]) : []),
  ];

  return (
    <section>
      <h2>{me.role === "medico" ? "Mis pacientes hoy" : "Pendientes"}</h2>
      <div className="tiles">
        {tiles.map(([label, n, anchor]) => (
          <a key={anchor} href={`#${anchor}`} className={`tile ${n ? "" : "zero"}`}>
            <strong>{n}</strong>
            <span>{label}</span>
          </a>
        ))}
      </div>

      {manager && (
        <div className="card" id="reportes">
          <h3>Reportes por revisar</h3>
          {data.reports.length === 0 ? (
            <p className="muted">Nada por revisar.</p>
          ) : (
            <ul className="inbox-list">
              {data.reports.map((r: any) => (
                <li key={r._id} onClick={() => onOpen(r.case._id)}>
                  <strong>{r.case.petName}</strong> <small className="muted">{r.case.code}</small> ·{" "}
                  {REPORT_TYPE_LABEL[r.type as keyof typeof REPORT_TYPE_LABEL]} de {r.authorName}
                  {r.submittedAt && <small className="muted"> · enviado {fmtDate(r.submittedAt)}</small>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Group id="autorizaciones" title="Requieren autorización del propietario" items={data.autorizaciones} onOpen={onOpen} countLabel="por autorizar" />
      <Group id="estudios" title="Necesitan estudios" items={data.estudios} onOpen={onOpen} countLabel="pendientes" />
      <Group id="pendientes" title="Pendientes de atender" items={data.pendientes} onOpen={onOpen} />
      <Group id="tratamiento" title="En tratamiento" items={data.enTratamiento} onOpen={onOpen} />
      <Group id="hospitalizados" title="Hospitalizados" items={data.hospitalizados} onOpen={onOpen} />
      <Group id="listos" title="Listos" items={data.listos} onOpen={onOpen} />
      {manager && <Group id="sinmedico" title="Sin médico asignado" items={data.sinMedico} onOpen={onOpen} />}
    </section>
  );
}

function Group({ id, title, items, onOpen, countLabel }: { id: string; title: string; items: Brief[]; onOpen: (id: Id<"cases">) => void; countLabel?: string }) {
  return (
    <div className="card" id={id}>
      <h3>{title} <small className="muted">({items.length})</small></h3>
      {items.length === 0 ? (
        <p className="muted">Ninguno.</p>
      ) : (
        <ul className="inbox-list">
          {items.map((c) => (
            <li key={c._id} onClick={() => onOpen(c._id)}>
              <strong>{c.petName}</strong> <small className="muted">{c.code}</small> · {c.ownerName}
              {c.medicoName && <small className="muted"> · {c.medicoName}</small>}
              {c.priority !== "normal" && <span className={`tag ${priorityClass(c.priority)}`}>{PRIORITY_LABEL[c.priority]}</span>}
              {c.count !== undefined && <span className="tag warn">{c.count} {countLabel}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
