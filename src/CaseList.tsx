import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import {
  can,
  CLINICAL_LABEL,
  currentShift,
  matchesCase,
  petFull,
  Me,
  PRIORITY_LABEL,
  priorityClass,
  Shift,
  SHIFT_LABEL,
} from "./lib";

type Status = "abierto" | "cerrado" | "archivado";

// Lo que cada médico necesita separar en su lista.
const FILTERS = {
  todos: { label: "Todos", test: () => true },
  pendiente: { label: "Pendientes", test: (c: any) => c.clinicalStatus === "pendiente" },
  en_tratamiento: { label: "Atendiendo", test: (c: any) => c.clinicalStatus === "en_tratamiento" },
  estudios: { label: "Necesitan estudios", test: (c: any) => c.studiesPending > 0 },
  autorizacion: { label: "Requieren autorización", test: (c: any) => c.servicesPendingAuth > 0 },
  listo: { label: "Listos", test: (c: any) => c.clinicalStatus === "listo" },
  hospitalizado: { label: "Hospitalizados", test: (c: any) => c.clinicalStatus === "hospitalizado" },
  sin_medico: { label: "Sin médico", test: (c: any) => !c.medicoId },
} as const;
type Filter = keyof typeof FILTERS;

const PRIORITY_ORDER = { urgente: 0, alta: 1, normal: 2, baja: 3 } as const;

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
  const searched = (cases ?? []).filter(
    (c) =>
      !q ||
      matchesCase(c, q) ||
      [c.petName, c.ownerName, c.medicoName ?? ""].some((s: string) => s.toLowerCase().includes(q)),
  );
  const shown = searched
    .filter(FILTERS[filter].test)
    .sort(
      (a, b) =>
        PRIORITY_ORDER[a.priority as keyof typeof PRIORITY_ORDER] -
        PRIORITY_ORDER[b.priority as keyof typeof PRIORITY_ORDER],
    );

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
          placeholder="Número de caso (ej. 1), mascota o propietario"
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
        {(Object.keys(FILTERS) as Filter[])
          .filter((f) => f !== "sin_medico" || all)
          .map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {FILTERS[f].label} ({searched.filter(FILTERS[f].test).length})
            </button>
          ))}
      </div>
      {cases === undefined ? (
        <p className="muted">Cargando…</p>
      ) : shown.length === 0 ? (
        <p className="muted">No hay casos aquí.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Caso</th>
              <th>Mascota</th>
              <th>Propietario</th>
              <th>Estado</th>
              {all && <th>Médico</th>}
              <th>Pendientes</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c._id} onClick={() => onOpen(c._id)}>
                <td>
                  {c.code}
                  <br />
                  <small className="muted">{c.shift ? SHIFT_LABEL[c.shift as Shift] : ""}</small>
                </td>
                <td>
                  {petFull(c.petName, c.ownerName)} <small className="muted">{c.species}</small>
                  {c.priority !== "normal" && (
                    <span className={`tag ${priorityClass(c.priority)}`}>{PRIORITY_LABEL[c.priority as keyof typeof PRIORITY_LABEL]}</span>
                  )}
                </td>
                <td>{c.ownerName}</td>
                <td>{CLINICAL_LABEL[c.clinicalStatus as keyof typeof CLINICAL_LABEL]}</td>
                {all && <td>{c.medicoName ?? <span className="tag warn">Sin asignar</span>}</td>}
                <td>
                  {c.servicesPendingAuth > 0 && <span className="tag warn">{c.servicesPendingAuth} por autorizar</span>}
                  {c.studiesPending > 0 && <span className="tag warn">{c.studiesPending} estudios</span>}
                  {c.reportsInReview > 0 && <span className="tag">{c.reportsInReview} reporte en revisión</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
