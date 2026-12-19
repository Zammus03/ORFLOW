import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { can, currentShift, errorText, Me, Shift, SHIFT_LABEL, STUDY_LABEL } from "./lib";

type StudyType = keyof typeof STUDY_LABEL;

type ServiceRow = { name: string; requiresAuth: boolean };

export function NewCase({ me, onCreated }: { me: Me; onCreated: (id: Id<"cases">) => void }) {
  const create = useMutation(api.cases.create);
  const canAssign = can(me, "asignarMedico");
  const medicos = useQuery(api.users.medicos, canAssign ? {} : "skip") as
    | { userId: Id<"users">; name: string; shift: string | null }[]
    | undefined;

  const [search, setSearch] = useState("");
  const owners = useQuery(api.cases.searchOwners, { text: search }) as any[] | undefined;
  const [owner, setOwner] = useState<any | null>(null);
  const [petId, setPetId] = useState<string>("nueva");
  const [microchip, setMicrochip] = useState<"si" | "no" | "desconocido">("desconocido");
  const [services, setServices] = useState<ServiceRow[]>([{ name: "", requiresAuth: false }]);
  const [shift, setShift] = useState<Shift>(() => currentShift());
  const [studies, setStudies] = useState<Partial<Record<StudyType, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    const n = (k: string) => (s(k) === "" ? undefined : Number(s(k)));
    setBusy(true);
    try {
      const id = await create({
        ownerId: owner?._id,
        owner: owner
          ? undefined
          : { name: s("ownerName"), phone: s("phone") || undefined, email: s("email") || undefined },
        petId: petId !== "nueva" ? (petId as Id<"pets">) : undefined,
        pet:
          petId !== "nueva"
            ? undefined
            : {
                name: s("petName"),
                species: s("species"),
                breed: s("breed") || undefined,
                sex: s("sex") as "macho" | "hembra" | "desconocido",
                ageYears: n("ageYears"),
                ageMonths: n("ageMonths"),
                ageApprox: f.get("ageApprox") === "on",
                microchip,
                microchipNumber: microchip === "si" ? s("microchipNumber") || undefined : undefined,
              },
        reason: s("reason"),
        anamnesis: s("anamnesis") || undefined,
        medicoId: (s("medicoId") || undefined) as Id<"users"> | undefined,
        shift,
        priority: s("priority") as any,
        weight: s("weight") || undefined,
        sdComments: s("sdComments") || undefined,
        sdInfo: s("sdInfo") || undefined,
        services: services.filter((r) => r.name.trim()),
        studies: (Object.entries(studies) as [StudyType, string][]).map(([type, reason]) => ({ type, reason })),
      });
      onCreated(id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={onSubmit}>
      <h2>Nuevo caso</h2>

      <fieldset>
        <legend>Propietario</legend>
        {owner ? (
          <p>
            <strong>{owner.name}</strong> {owner.phone && <span className="muted">· {owner.phone}</span>}{" "}
            <button type="button" className="link" onClick={() => { setOwner(null); setPetId("nueva"); }}>
              Cambiar
            </button>
          </p>
        ) : (
          <>
            <label>
              Buscar propietario registrado
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre" />
            </label>
            {owners && owners.length > 0 && (
              <ul className="picker">
                {owners.map((o) => (
                  <li key={o._id}>
                    <button type="button" onClick={() => setOwner(o)}>
                      {o.name} <small className="muted">{o.pets.map((p: any) => p.name).join(", ")}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted">O regístralo nuevo:</p>
            <div className="row">
              <label>Nombre<input name="ownerName" required /></label>
              <label>Teléfono / WhatsApp<input name="phone" /></label>
              <label>Correo<input name="email" type="email" /></label>
            </div>
          </>
        )}
      </fieldset>

      <fieldset>
        <legend>Mascota</legend>
        {owner && owner.pets.length > 0 && (
          <label>
            Mascota
            <select value={petId} onChange={(e) => setPetId(e.target.value)}>
              {owner.pets.map((p: any) => (
                <option key={p._id} value={p._id}>{p.name} ({p.species})</option>
              ))}
              <option value="nueva">+ Otra mascota</option>
            </select>
          </label>
        )}
        {petId === "nueva" && (
          <>
            <div className="row">
              <label>Nombre<input name="petName" required /></label>
              <label>Especie<input name="species" required placeholder="Perro, gato…" /></label>
              <label>Raza<input name="breed" /></label>
              <label>
                Sexo
                <select name="sex" defaultValue="desconocido">
                  <option value="macho">Macho</option>
                  <option value="hembra">Hembra</option>
                  <option value="desconocido">Sin registrar</option>
                </select>
              </label>
            </div>
            <div className="row">
              <label>Años<input name="ageYears" type="number" min={0} max={40} /></label>
              <label>Meses<input name="ageMonths" type="number" min={0} max={11} /></label>
              <label className="check"><input name="ageApprox" type="checkbox" /> Edad aproximada</label>
            </div>
            <div className="row">
              <label>
                ¿Tiene microchip?
                <select value={microchip} onChange={(e) => setMicrochip(e.target.value as any)}>
                  <option value="desconocido">No se sabe</option>
                  <option value="si">Sí</option>
                  <option value="no">No</option>
                </select>
              </label>
              {microchip === "si" && (
                <label>Número de microchip (opcional)<input name="microchipNumber" /></label>
              )}
            </div>
          </>
        )}
      </fieldset>

      <fieldset>
        <legend>Caso</legend>
        <label>
          Turno
          <select value={shift} onChange={(e) => setShift(e.target.value as Shift)}>
            <option value="dia">{SHIFT_LABEL.dia}</option>
            <option value="noche">{SHIFT_LABEL.noche}</option>
          </select>
        </label>
        <div className="row">
          <label>
            Prioridad
            <select name="priority" defaultValue="normal">
              <option value="baja">Baja</option>
              <option value="normal">Normal</option>
              <option value="alta">Alta</option>
              <option value="urgente">Urgente</option>
            </select>
          </label>
          <label>Peso al ingreso<input name="weight" placeholder="ej. 12.5 kg" /></label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Información de San Diego</legend>
        <label>Motivo de consulta<input name="reason" required /></label>
        <label>Anamnesis<textarea name="anamnesis" rows={3} /></label>
        <label>Comentarios del médico de San Diego<textarea name="sdComments" rows={3} /></label>
        <label>Información relevante recibida<textarea name="sdInfo" rows={2} /></label>
      </fieldset>

      <fieldset>
        <legend>Asignación</legend>
        {canAssign && (
          <label>
            Médico asignado
            <select name="medicoId" defaultValue="">
              <option value="">Asignar después</option>
              {sortByShift(medicos, shift).map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                  {m.shift ? ` · ${SHIFT_LABEL[m.shift as Shift | "ambos"]}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>

      <fieldset>
        <legend>Estudios que se requieren</legend>
        <p className="muted small">Marca los que ya se sabe que necesita. El médico puede agregar más desde el caso.</p>
        {(Object.keys(STUDY_LABEL) as StudyType[]).map((t) => (
          <div className="row" key={t}>
            <label className="check">
              <input
                type="checkbox"
                checked={t in studies}
                onChange={(e) => {
                  const next = { ...studies };
                  if (e.target.checked) next[t] = "";
                  else delete next[t];
                  setStudies(next);
                }}
              />{" "}
              {STUDY_LABEL[t]}
            </label>
            {t in studies && (
              <input
                placeholder="¿Cuál? (ej. hemograma completo, tórax 2 proyecciones)"
                value={studies[t]}
                onChange={(e) => setStudies({ ...studies, [t]: e.target.value })}
              />
            )}
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend>Servicios solicitados</legend>
        {services.map((r, i) => (
          <div className="row" key={i}>
            <input
              placeholder="Ej. Rayos X, hemograma, cirugía"
              value={r.name}
              onChange={(e) => setServices(services.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={r.requiresAuth}
                onChange={(e) =>
                  setServices(services.map((x, j) => (j === i ? { ...x, requiresAuth: e.target.checked } : x)))
                }
              />{" "}
              Requiere autorización del propietario
            </label>
          </div>
        ))}
        <button type="button" className="link" onClick={() => setServices([...services, { name: "", requiresAuth: false }])}>
          + Agregar otro servicio
        </button>
      </fieldset>

      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>Guardar caso</button>
    </form>
  );
}

/** Primero los médicos del turno del caso, luego los demás. */
export function sortByShift<T extends { shift: string | null; name: string }>(
  list: T[] | undefined,
  shift: Shift | undefined,
): T[] {
  const rank = (m: T) => (m.shift === shift || m.shift === "ambos" ? 0 : m.shift ? 2 : 1);
  return [...(list ?? [])].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
