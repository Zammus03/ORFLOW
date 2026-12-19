import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { can, Me } from "./lib";

type Run = (fn: () => Promise<unknown>) => Promise<void>;

/** Lo que llega de San Diego, visible apenas se abre el caso. */
export function IntakeCard({ me, c, pet, owner, run }: { me: Me; c: any; pet: any; owner: any; run: Run }) {
  const updateIntake = useMutation(api.cases.updateIntake);
  const editable = can(me, "editarIngreso");
  const [mode, setMode] = useState<"view" | "intake" | "patient">("view");

  async function onIntake(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "");
    await run(async () => {
      await updateIntake({
        caseId: c._id,
        reason: s("reason"),
        anamnesis: s("anamnesis"),
        sdComments: s("sdComments"),
        sdInfo: s("sdInfo"),
        weight: s("weight"),
      });
      setMode("view");
    });
  }

  return (
    <div className="card sd">
      <div className="toolbar">
        <h3>Información de San Diego</h3>
        {editable && mode === "view" && (
          <>
            <button className="link" onClick={() => setMode("intake")}>Editar</button>
            <button className="link" onClick={() => setMode("patient")}>Corregir datos del paciente</button>
          </>
        )}
      </div>
      {mode === "intake" ? (
        <form className="form" onSubmit={onIntake}>
          <label>Motivo de consulta<input name="reason" defaultValue={c.reason} required /></label>
          <label>Anamnesis (San Diego)<textarea name="anamnesis" rows={3} defaultValue={c.anamnesis ?? ""} /></label>
          <label>Comentarios del médico de San Diego<textarea name="sdComments" rows={3} defaultValue={c.sdComments ?? ""} /></label>
          <label>Información relevante recibida<textarea name="sdInfo" rows={3} defaultValue={c.sdInfo ?? ""} /></label>
          <label>Peso al ingreso<input name="weight" defaultValue={c.weight ?? ""} placeholder="ej. 12.5 kg" /></label>
          <div className="row">
            <button className="primary">Guardar</button>
            <button type="button" className="link" onClick={() => setMode("view")}>Cancelar</button>
          </div>
        </form>
      ) : mode === "patient" ? (
        <PatientForm c={c} pet={pet} owner={owner} run={run} onDone={() => setMode("view")} />
      ) : (
        <dl>
          <div><dt>Motivo de consulta</dt><dd className="pre">{c.reason}</dd></div>
          <div><dt>Anamnesis</dt><dd className="pre">{c.anamnesis || <span className="muted">Sin registrar</span>}</dd></div>
          <div><dt>Comentarios del médico de San Diego</dt><dd className="pre">{c.sdComments || <span className="muted">Sin registrar</span>}</dd></div>
          <div><dt>Información relevante recibida</dt><dd className="pre">{c.sdInfo || <span className="muted">Sin registrar</span>}</dd></div>
        </dl>
      )}
    </div>
  );
}

function PatientForm({ c, pet, owner, run, onDone }: { c: any; pet: any; owner: any; run: Run; onDone: () => void }) {
  const updatePatient = useMutation(api.cases.updatePatient);
  const [microchip, setMicrochip] = useState(pet?.microchip ?? "desconocido");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    const n = (k: string) => (s(k) === "" ? undefined : Number(s(k)));
    await run(async () => {
      await updatePatient({
        caseId: c._id,
        owner: { name: s("ownerName"), phone: s("phone") || undefined, email: s("email") || undefined },
        pet: {
          name: s("petName"),
          species: s("species"),
          breed: s("breed") || undefined,
          sex: s("sex") as any,
          ageYears: n("ageYears"),
          ageMonths: n("ageMonths"),
          ageApprox: f.get("ageApprox") === "on",
          microchip,
          microchipNumber: microchip === "si" ? s("microchipNumber") || undefined : undefined,
        },
      });
      onDone();
    });
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="row">
        <label>Propietario<input name="ownerName" defaultValue={owner?.name} required /></label>
        <label>Teléfono<input name="phone" defaultValue={owner?.phone ?? ""} /></label>
        <label>Correo<input name="email" type="email" defaultValue={owner?.email ?? ""} /></label>
      </div>
      <div className="row">
        <label>Mascota<input name="petName" defaultValue={pet?.name} required /></label>
        <label>Especie<input name="species" defaultValue={pet?.species} required /></label>
        <label>Raza<input name="breed" defaultValue={pet?.breed ?? ""} /></label>
        <label>
          Sexo
          <select name="sex" defaultValue={pet?.sex ?? "desconocido"}>
            <option value="macho">Macho</option>
            <option value="hembra">Hembra</option>
            <option value="desconocido">Sin registrar</option>
          </select>
        </label>
      </div>
      <div className="row">
        <label>Años<input name="ageYears" type="number" min={0} max={40} defaultValue={pet?.ageYears ?? ""} /></label>
        <label>Meses<input name="ageMonths" type="number" min={0} max={11} defaultValue={pet?.ageMonths ?? ""} /></label>
        <label className="check"><input name="ageApprox" type="checkbox" defaultChecked={pet?.ageApprox} /> Edad aproximada</label>
        <label>
          Microchip
          <select value={microchip} onChange={(e) => setMicrochip(e.target.value)}>
            <option value="desconocido">No se sabe</option>
            <option value="si">Sí</option>
            <option value="no">No</option>
          </select>
        </label>
        {microchip === "si" && <label>Número<input name="microchipNumber" defaultValue={pet?.microchipNumber ?? ""} /></label>}
      </div>
      <div className="row">
        <button className="primary">Guardar datos</button>
        <button type="button" className="link" onClick={onDone}>Cancelar</button>
      </div>
    </form>
  );
}
