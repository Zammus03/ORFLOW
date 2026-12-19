import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import {
  AUTH_LABEL,
  can,
  CLINICAL_LABEL,
  ClinicalStatus,
  errorText,
  fmtAge,
  fmtDate,
  Me,
  Priority,
  PRIORITY_LABEL,
  priorityClass,
  petFull,
  SEX_LABEL,
  Shift,
  SHIFT_LABEL,
} from "./lib";
import { sortByShift } from "./NewCase";
import { canEditClinical, ExamCard, HistoryCard } from "./Clinical";
import { Attachments } from "./Attachments";
import { canWork, ExternalsCard, PrescriptionsCard, ReportsCard, StudiesCard } from "./Work";
import { IntakeCard } from "./Intake";
import { Timeline } from "./Timeline";
import { HospitalCard } from "./Hospital";
import { SurgeryCard } from "./Surgery";

type Panel = "reporte" | "receta" | "estudio" | "externo" | "autorizacion" | "cirugia" | null;

type AuthValue = keyof typeof AUTH_LABEL;

export function CaseDetail({
  me,
  caseId,
  onBack,
  onOpenReport,
  onPrintReport,
  onPrintPrescription,
  onPrintAnamnesis,
}: {
  me: Me;
  caseId: Id<"cases">;
  onBack: () => void;
  onOpenReport: () => void;
  onPrintReport: (id: Id<"reports">) => void;
  onPrintPrescription: (id: Id<"prescriptions">) => void;
  onPrintAnamnesis: () => void;
}) {
  const data = useQuery(api.cases.get, { caseId }) as any | undefined;
  const medicos = useQuery(api.users.medicos, can(me, "asignarMedico") ? {} : "skip") as
    | { userId: Id<"users">; name: string; shift: string | null }[]
    | undefined;
  const assign = useMutation(api.cases.assign);
  const setShift = useMutation(api.cases.setShift);
  const setClinicalStatus = useMutation(api.cases.setClinicalStatus);
  const setPriority = useMutation(api.cases.setPriority);
  const [panel, setPanel] = useState<Panel>(null);
  const setStatus = useMutation(api.cases.setStatus);
  const addService = useMutation(api.services.add);
  const setAuthorization = useMutation(api.services.setAuthorization);
  const setPerformed = useMutation(api.services.setPerformed);
  const addComment = useMutation(api.cases.addComment);

  const [error, setError] = useState<string | null>(null);
  const [newService, setNewService] = useState("");
  const [newServiceAuth, setNewServiceAuth] = useState(true);
  const [newServiceReason, setNewServiceReason] = useState("");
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

  const weight = c.weight ?? c.exam?.peso;
  const panelProps = (key: Panel) => ({
    me, c, data, run,
    open: panel === key,
    setOpen: (v: boolean) => setPanel(v ? key : null),
  });
  const go = (key: Panel, anchor: string) => {
    setPanel(key);
    setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const status = c.clinicalStatus as ClinicalStatus;
  const mayChangeStatus = canWork(me, c, "cambiarEstadoClinico");
  const isMineCase = me.role !== "medico" || c.medicoId === me.userId;

  return (
    <section className="detail">
      <div className="toolbar no-print">
        <button className="link" onClick={onBack}>← Volver</button>
        <button className="link" onClick={onOpenReport}>Expediente completo / imprimir</button>
      </div>

      <div className="card patient">
        <div className="toolbar">
          <h2>
            {petFull(pet?.name, owner?.name)} <small className="muted">{c.code}</small>
          </h2>
          <span className={`tag ${priorityClass(c.priority)}`}>Prioridad {PRIORITY_LABEL[c.priority as Priority].toLowerCase()}</span>
          <span className="tag status">{CLINICAL_LABEL[status]}</span>
          {c.onlyConsult && <span className="tag ok">Solo consulta</span>}
          {!open && <span className="tag">{c.status}</span>}
        </div>
        <div className="facts">
          <div><dt>Especie</dt><dd>{pet?.species}{pet?.breed ? ` · ${pet.breed}` : ""}</dd></div>
          <div><dt>Sexo</dt><dd>{SEX_LABEL[(pet?.sex ?? "desconocido") as keyof typeof SEX_LABEL]}</dd></div>
          <div><dt>Edad</dt><dd>{pet && fmtAge(pet)}</dd></div>
          <div><dt>Peso</dt><dd>{weight || "Sin registrar"}</dd></div>
          <div><dt>Propietario</dt><dd>{owner?.name}{owner?.phone ? ` · ${owner.phone}` : ""}</dd></div>
          <div><dt>Médico</dt><dd>{c.medicoName ?? "Sin asignar"}</dd></div>
        </div>

        <div className="actions no-print">
          {mayChangeStatus && status === "pendiente" && (
            <button className="primary" onClick={() => run(() => setClinicalStatus({ caseId, clinicalStatus: "en_tratamiento" }))}>Iniciar tratamiento</button>
          )}
          {canWork(me, c, "registrarClinica") && <button onClick={() => go("reporte", "reportes")}>Subir reporte</button>}
          {can(me, "comentar") && <button onClick={() => go(null, "notas")}>Agregar comentario</button>}
          {open && can(me, "agregarServicio") && isMineCase && (
            <button onClick={() => { setNewServiceAuth(true); go("autorizacion", "servicios"); }}>Solicitar autorización</button>
          )}
          {can(me, "registrarHospital") && isMineCase && open && (
            <button onClick={() => go(null, status === "hospitalizado" || data.hospitalNotes.length ? "hospital" : "notas")}>Agregar evolución</button>
          )}
          {canWork(me, c, "registrarClinica") && <button onClick={() => go("receta", "recetas")}>Receta</button>}
          {canWork(me, c, "gestionarEstudios") && <button onClick={() => go("estudio", "estudios")}>Solicitar estudio</button>}
          {canWork(me, c, "gestionarEstudios") && <button onClick={() => go("externo", "externos")}>Especialista / externo</button>}
          {canWork(me, c, "registrarClinica") && <button onClick={() => go("cirugia", "cirugia")}>Cirugía</button>}
          {mayChangeStatus && status !== "hospitalizado" && status !== "entregado" && (
            <button onClick={() => run(() => setClinicalStatus({ caseId, clinicalStatus: "hospitalizado" }))}>Hospitalizar</button>
          )}
          {mayChangeStatus && status !== "listo" && status !== "entregado" && (
            <button onClick={() => document.getElementById("marcar-listo")?.scrollIntoView({ behavior: "smooth" })}>Ir a marcar listo ↓</button>
          )}
          {mayChangeStatus && status === "hospitalizado" && (
            <button onClick={() => run(() => setClinicalStatus({ caseId, clinicalStatus: "en_tratamiento" }))}>Sacar de hospitalización</button>
          )}
          {mayChangeStatus && status === "listo" && (
            <button onClick={() => run(() => setClinicalStatus({ caseId, clinicalStatus: "entregado" }))}>Registrar regreso</button>
          )}
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <IntakeCard me={me} c={c} pet={pet} owner={owner} run={run} />
      <Timeline events={events} />
      {(status === "hospitalizado" || data.hospitalNotes.length > 0) && (
        <HospitalCard me={me} c={c} notes={data.hospitalNotes} run={run} />
      )}

      {can(me, "asignarMedico") || can(me, "cambiarEstadoCaso") || mayChangeStatus ? (
        <div className="card no-print">
          <h3>Asignación</h3>
          <div className="grid">
            <label>
              Médico
              <select
                value={c.medicoId ?? ""}
                disabled={!can(me, "asignarMedico")}
                onChange={(e) => run(() => assign({ caseId, medicoId: (e.target.value || undefined) as Id<"users"> | undefined }))}
              >
                <option value="">Sin asignar</option>
                {c.medicoId && !medicos?.some((m) => m.userId === c.medicoId) && <option value={c.medicoId}>{c.medicoName}</option>}
                {sortByShift(medicos, c.shift).map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                    {m.shift ? ` · ${SHIFT_LABEL[m.shift as Shift | "ambos"]}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Turno
              <select
                value={c.shift ?? ""}
                disabled={!can(me, "asignarMedico")}
                onChange={(e) => run(() => setShift({ caseId, shift: e.target.value as Shift }))}
              >
                {!c.shift && <option value="">Sin turno</option>}
                <option value="dia">{SHIFT_LABEL.dia}</option>
                <option value="noche">{SHIFT_LABEL.noche}</option>
              </select>
            </label>
            <label>
              Prioridad
              <select
                value={c.priority}
                disabled={!mayChangeStatus}
                onChange={(e) => run(() => setPriority({ caseId, priority: e.target.value as Priority }))}
              >
                {Object.entries(PRIORITY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label>
              Estado del caso
              <select
                value={c.status}
                disabled={!can(me, "cambiarEstadoCaso")}
                onChange={(e) => run(() => setStatus({ caseId, status: e.target.value as any }))}
              >
                <option value="abierto">Abierto</option>
                <option value="cerrado">Cerrado</option>
                <option value="archivado">Archivado</option>
              </select>
            </label>
          </div>
        </div>
      ) : null}

      <ReportsCard {...panelProps("reporte")} onPrint={onPrintReport} />
      <StudiesCard {...panelProps("estudio")} />

      <div className={`card ${panel === "autorizacion" ? "focus" : ""}`} id="servicios">
        <h3>Servicios y autorizaciones</h3>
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
                await addService({
                  caseId,
                  name: newService,
                  requiresAuth: managesAuth ? newServiceAuth : true,
                  reason: newServiceReason || undefined,
                });
                setNewService("");
                setNewServiceReason("");
                setPanel(null);
              });
            }}
          >
            <input
              placeholder={managesAuth ? "Agregar servicio" : "Solicitar servicio adicional"}
              value={newService}
              onChange={(e) => setNewService(e.target.value)}
            />
            <input
              placeholder="Motivo (para el propietario)"
              value={newServiceReason}
              onChange={(e) => setNewServiceReason(e.target.value)}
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

      <SurgeryCard {...panelProps("cirugia")} />
      <PrescriptionsCard {...panelProps("receta")} onPrint={onPrintPrescription} />
      <ExternalsCard {...panelProps("externo")} />
      <HistoryCard me={me} c={c} run={run} onPrint={onPrintAnamnesis} />
      <ExamCard me={me} c={c} run={run} onPrint={onPrintAnamnesis} />
      <div className="card">
        <h3>Videos y fotos del caso</h3>
        <Attachments caseId={caseId} media={media} target={{}} editable={canEditClinical(me, c)} />
        {!media.some((m: any) => !m.studyId && !m.externalId && !m.reportId) && !canEditClinical(me, c) && (
          <p className="muted">Sin archivos sueltos. Los de estudios y reportes están en su sección.</p>
        )}
      </div>

      <div className="card" id="notas">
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

      {mayChangeStatus && status !== "listo" && status !== "entregado" && (
        <ReadyCard
          data={data}
          onReady={(onlyConsult) => run(() => setClinicalStatus({ caseId, clinicalStatus: "listo", onlyConsult }))}
        />
      )}
    </section>
  );
}

/**
 * Al final de la hoja: marcar que la mascota está lista. Si no hubo estudios,
 * tratamientos, recetas ni cirugía, se sugiere registrar que fue solo consulta.
 */
function ReadyCard({ data, onReady }: { data: any; onReady: (onlyConsult: boolean) => void }) {
  const nothingElse =
    data.studies.length === 0 &&
    data.services.length === 0 &&
    data.prescriptions.length === 0 &&
    (data.surgeries ?? []).length === 0 &&
    data.externals.length === 0 &&
    data.hospitalNotes.length === 0;
  const [onlyConsult, setOnlyConsult] = useState(nothingElse);
  return (
    <div className="card ready no-print" id="marcar-listo">
      <h3>¿La mascota está lista?</h3>
      <label className="check">
        <input type="checkbox" checked={onlyConsult} onChange={(e) => setOnlyConsult(e.target.checked)} />{" "}
        Fue solo consulta (no necesitó estudios, tratamientos ni cirugía)
      </label>
      {!nothingElse && onlyConsult && (
        <p className="muted small">Ojo: el caso tiene estudios, servicios, recetas o cirugía registrados.</p>
      )}
      <button className="success big" onClick={() => onReady(onlyConsult)}>✓ Marcar listo</button>
    </div>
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
