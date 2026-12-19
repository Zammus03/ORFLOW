import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { can, currentShift, Me, Shift, SHIFT_LABEL } from "./lib";

type Status = "abierto" | "cerrado" | "archivado";
type Filter = "todos" | "pendientes" | "sin_medico";

export function CaseList({ me, onOpen }: { me: Me; onOpen: (id: Id<"cases">) => void }) {
  const [status, setStatus] = useState<Status>("abierto");
  const [filter, setFilter] = useState<Filter>("todos");
  const [text, setText] = useState("");
  // Gerencia empieza viendo el turno en curso; un médico ve todos los suyos.
  const [shift, setShift] = useState<Shift | "todos">(() =>
    me.role === "medico" ? "todos" : currentShift(),
  );
  const cases = useQuery(api.cases.list, {
    status,
    shift: shift === "todos" ? undefined : shift,
  }) as any[] | undefined;
  const all = can(me, "verTodosLosCasos");

  const q = text.trim().toLowerCase();
  const shown = (cases ?? []).filter((c) => {
    if (filter === "pendientes" && c.servicesPendingAuth === 0) return false;
    if (filter === "sin_medico" && c.medicoId) return false;
    if (!q) return true;
    return [c.petName, c.ownerName, String(c.folio), c.medicoName ?? ""].some((s) =>
      s.toLowerCase().includes(q),
    );
  });
  const pending = (cases ?? []).filter((c) => c.servicesPendingAuth > 0).length;
  const unassigned = (cases ?? []).filter((c) => !c.medicoId).length;

  return (
    <section>
      <div className="toolbar">
        <h2>{all ? "Casos" : "Mis pacientes"}</h2>
        <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
          <option value="abierto">Abiertos</option>
          <option value="cerrado">Cerrados</option>
          <option value="archivado">Archivados</option>
        </select>
        <input
          placeholder="Buscar mascota, propietario o folio"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className="chips shifts">
        {(["dia", "noche", "todos"] as const).map((s) => (
          <button key={s} className={shift === s ? "on" : ""} onClick={() => setShift(s)}>
            {s === "todos" ? "Ambos turnos" : `Turno de ${SHIFT_LABEL[s].toLowerCase()}`}
            {s === currentShift() && " (ahora)"}
          </button>
        ))}
      </div>
      <div className="chips">
        <button className={filter === "todos" ? "on" : ""} onClick={() => setFilter("todos")}>
          Todos ({cases?.length ?? 0})
        </button>
        <button
          className={filter === "pendientes" ? "on" : ""}
          onClick={() => setFilter("pendientes")}
        >
          Con autorización pendiente ({pending})
        </button>
        {all && (
          <button
            className={filter === "sin_medico" ? "on" : ""}
            onClick={() => setFilter("sin_medico")}
          >
            Sin médico ({unassigned})
          </button>
        )}
      </div>
      {cases === undefined ? (
        <p className="muted">Cargando…</p>
      ) : shown.length === 0 ? (
        <p className="muted">No hay casos aquí.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Folio</th>
              <th>Turno</th>
              <th>Mascota</th>
              <th>Propietario</th>
              <th>Motivo</th>
              {all && <th>Médico</th>}
              <th>Servicios</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c._id} onClick={() => onOpen(c._id)}>
                <td>#{c.folio}</td>
                <td>{c.shift ? SHIFT_LABEL[c.shift as Shift] : "—"}</td>
                <td>
                  {c.petName} <small className="muted">{c.species}</small>
                </td>
                <td>{c.ownerName}</td>
                <td>{c.reason}</td>
                {all && <td>{c.medicoName ?? <span className="tag warn">Sin asignar</span>}</td>}
                <td>
                  {c.servicesDone}/{c.servicesTotal} hechos
                  {c.reportStatus === "en_revision" && <span className="tag warn">Reporte por revisar</span>}
                  {c.reportStatus === "aprobado" && <span className="tag">Reporte aprobado</span>}
                  {c.servicesPendingAuth > 0 && (
                    <span className="tag warn">{c.servicesPendingAuth} por autorizar</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
