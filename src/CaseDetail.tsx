import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { AUTH_LABEL, can, errorText, fmtAge, fmtDate, Me, Shift, SHIFT_LABEL } from "./lib";
import { sortByShift } from "./NewCase";
import { ExamCard, HistoryCard, MediaCard, ReportBar } from "./Clinical";

type AuthValue = keyof typeof AUTH_LABEL;

export function CaseDetail({ me, caseId, onBack, onOpenReport }: { me: Me; caseId: Id<"cases">; onBack: () => void; onOpenReport: () => void }) {
  const data = useQuery(api.cases.get, { caseId }) as any | undefined;
  const medicos = useQuery(api.users.medicos, can(me, "asignarMedico") ? {} : "skip") as
    | { userId: Id<"users">; name: string; shift: string | null }[]
    | undefined;
  const assign = useMutation(api.cases.assign);
  const setShift = useMutation(api.cases.setShift);
  const setStatus = useMutation(api.cases.setStatus);
  const addService = useMutation(api.services.add);
  const setAuthorization = useMutation(api.services.setAuthorization);
  const setPerformed = useMutation(api.services.setPerformed);
  const addComment = useMutation(api.cases.addComment);

  const [error, setError] = useState<string | null>(null);
  const [newService, setNewService] = useState("");
  const [newServiceAuth, setNewServiceAuth] = useState(true);
  const [comment, setComment] = useState("");

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (data === undefined) return <p className="muted">Cargando…</p>;
  const { case: c, pet, owner, services, comments, events, media } = data;
  const open = c.status === "abierto";
  const managesAuth = can(me, "registrarAutorizacion");

  return (
    <section className="detail">
      <button className="link" onClick={onBack}>← Volver</button>
      <div className="card">
        <div className="toolbar">
          <h2>
            #{c.folio} · {pet?.name} <small className="muted">{pet?.species}</small>
          </h2>
          <span className={`tag ${open ? "ok" : ""}`}>{c.status}</span>
          {can(me, "cambiarEstadoCaso") && (
            <select value={c.status} onChange={(e) => run(() => setStatus({ caseId, status: e.target.value as any }))}>
              <option value="abierto">Abierto</option>
              <option value="cerrado">Cerrado</option>
              <option value="archivado">Archivado</option>
            </select>
          )}
        </div>
        <div className="grid">
          <div>
            <h3>Mascota</h3>
            <p>{pet?.breed ?? "Raza no registrada"} · {pet && fmtAge(pet)}</p>
            <p>
              Microchip:{" "}
              {pet?.microchip === "si" ? `Sí${pet.microchipNumber ? ` (${pet.microchipNumber})` : ""}` : pet?.microchip === "no" ? "No" : "No se sabe"}
            </p>
          </div>
          <div>
            <h3>Propietario</h3>
            <p>{owner?.name}</p>
            <p className="muted">{[owner?.phone, owner?.email].filter(Boolean).join(" · ")}</p>
          </div>
          <div>
            <h3>Turno</h3>
            {can(me, "asignarMedico") ? (
              <select
                value={c.shift ?? ""}
                onChange={(e) => run(() => setShift({ caseId, shift: e.target.value as Shift }))}
              >
                {!c.shift && <option value="">Sin turno</option>}
                <option value="dia">{SHIFT_LABEL.dia}</option>
                <option value="noche">{SHIFT_LABEL.noche}</option>
              </select>
            ) : (
              <p>{c.shift ? SHIFT_LABEL[c.shift as Shift] : "Sin turno"}</p>
            )}
          </div>
          <div>
            <h3>Médico</h3>
            {can(me, "asignarMedico") ? (
              <select
                value={c.medicoId ?? ""}
                onChange={(e) => run(() => assign({ caseId, medicoId: (e.target.value || undefined) as Id<"users"> | undefined }))}
              >
                <option value="">Sin asignar</option>
                {sortByShift(medicos, c.shift).map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                    {m.shift ? ` · ${SHIFT_LABEL[m.shift as Shift | "ambos"]}` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <p>{c.medicoName ?? "Sin asignar"}</p>
            )}
          </div>
        </div>
        <h3>Motivo</h3>
        <p>{c.reason}</p>
      </div>

      {error && <p className="error">{error}</p>}

      <ReportBar me={me} c={c} run={run} onOpenReport={onOpenReport} />
      <HistoryCard me={me} c={c} run={run} />
      <ExamCard me={me} c={c} run={run} />
      <MediaCard me={me} c={c} media={media} run={run} />

      <div className="card">
        <h3>Servicios</h3>
        {services.length === 0 && <p className="muted">Sin servicios.</p>}
        <ul className="services">
          {services.map((s: any) => {
            const allowed = s.authorization === "no_requiere" || s.authorization === "autorizado";
            const mayMark =
              can(me, "marcarRealizado") && open && (me.role !== "medico" || c.medicoId === me.userId);
            return (
              <li key={s._id} className={s.performed ? "done" : ""}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={s.performed}
                    disabled={!mayMark || (!s.performed && !allowed)}
                    title={!allowed ? "Falta la autorización del propietario" : ""}
                    onChange={(e) => run(() => setPerformed({ serviceId: s._id, performed: e.target.checked }))}
                  />
                  <strong>{s.name}</strong>
                </label>
                <span className={`tag ${s.authorization === "pendiente" ? "warn" : s.authorization === "rechazado" ? "bad" : "ok"}`}>
                  {AUTH_LABEL[s.authorization as AuthValue]}
                </span>
                <small className="muted">
                  Pidió {s.requestedByName}
                  {s.authorizationByName && ` · ${s.authorizationByName} registró la respuesta${s.authorizationNote ? ` (${s.authorizationNote})` : ""}`}
                  {s.performed && ` · Realizado por ${s.performedByName} ${fmtDate(s.performedAt)}`}
                </small>
                {managesAuth && !s.performed && (
                  <AuthControls
                    value={s.authorization}
                    onSave={(authorization, note) =>
                      run(() => setAuthorization({ serviceId: s._id, authorization, note }))
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
        {open && can(me, "agregarServicio") && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await addService({ caseId, name: newService, requiresAuth: managesAuth ? newServiceAuth : true });
                setNewService("");
              });
            }}
          >
            <input
              placeholder={managesAuth ? "Agregar servicio" : "Solicitar servicio adicional"}
              value={newService}
              onChange={(e) => setNewService(e.target.value)}
            />
            {managesAuth && (
              <label className="check">
                <input type="checkbox" checked={newServiceAuth} onChange={(e) => setNewServiceAuth(e.target.checked)} />{" "}
                Requiere autorización
              </label>
            )}
            <button disabled={!newService.trim()}>{managesAuth ? "Agregar" : "Solicitar"}</button>
          </form>
        )}
        {!managesAuth && open && (
          <p className="muted small">Lo que solicites queda pendiente hasta que gerencia registre la respuesta del propietario.</p>
        )}
      </div>

      <div className="card">
        <h3>Notas de evolución</h3>
        <p className="muted small">Todo lo que se anote aquí aparece en el reporte final.</p>
        {comments.map((m: any) => (
          <p key={m._id}>
            <strong>{m.userName}</strong> <small className="muted">{fmtDate(m._creationTime)}</small>
            <br />
            <span className="pre">{m.text}</span>
          </p>
        ))}
        {can(me, "comentar") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await addComment({ caseId, text: comment });
                setComment("");
              });
            }}
          >
            <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Escribe una nota (evolución, indicaciones, cambios)" />
            <button disabled={!comment.trim()}>Agregar nota</button>
          </form>
        )}
      </div>

      <details className="card">
        <summary>Historial de cambios ({events.length})</summary>
        <ul className="history">
          {[...events].reverse().map((ev: any) => (
            <li key={ev._id}>
              <small className="muted">{fmtDate(ev._creationTime)}</small> {ev.userName}: {ev.action}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function AuthControls({ value, onSave }: { value: AuthValue; onSave: (v: AuthValue, note?: string) => void }) {
  const [choice, setChoice] = useState<AuthValue>(value);
  const [note, setNote] = useState("");
  const needsNote = choice === "autorizado" || choice === "rechazado";
  return (
    <div className="row auth">
      <select value={choice} onChange={(e) => setChoice(e.target.value as AuthValue)}>
        {Object.entries(AUTH_LABEL).map(([k, label]) => (
          <option key={k} value={k}>{label}</option>
        ))}
      </select>
      {needsNote && (
        <input placeholder="¿Cómo respondió? (llamada, WhatsApp, firma…)" value={note} onChange={(e) => setNote(e.target.value)} />
      )}
      <button
        disabled={choice === value && !note || (needsNote && !note.trim())}
        onClick={() => {
          onSave(choice, note || undefined);
          setNote("");
        }}
      >
        Guardar
      </button>
    </div>
  );
}
