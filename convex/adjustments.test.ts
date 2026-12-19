/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function setup(studies?: { type: "laboratorio" | "rayos_x"; reason: string }[]) {
  const t = convexTest(schema, modules);
  const make = async (name: string, role: "gerente" | "medico") => {
    const userId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { name, email: `${name}@t.mx` });
      await ctx.db.insert("profiles", { userId: id, name, role, active: true });
      return id;
    });
    return { userId, as: t.withIdentity({ subject: `${userId}|s` }) };
  };
  const gerente = await make("Gerente", "gerente");
  const medico = await make("Medico", "medico");
  const otro = await make("Otro", "medico");
  const caseId = await gerente.as.mutation(api.cases.create, {
    owner: { name: "Ana" },
    pet: { name: "Toby", species: "Perro", ageApprox: false, microchip: "no", sex: "macho" },
    reason: "Revisión",
    shift: "dia",
    medicoId: medico.userId,
    services: [],
    studies,
  });
  return { t, gerente, medico, otro, caseId };
}

describe("ajustes del caso", () => {
  it("registra que fue solo consulta al marcar listo", async () => {
    const { medico, caseId } = await setup();
    await expect(
      medico.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "hospitalizado", onlyConsult: true }),
    ).rejects.toThrow(/listo/);
    await medico.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "listo", onlyConsult: true });
    const d = await medico.as.query(api.cases.get, { caseId });
    expect(d.case.onlyConsult).toBe(true);
    expect(d.case.clinicalStatus).toBe("listo");
    expect(d.events.some((e: any) => e.kind === "consulta")).toBe(true);
  });

  it("los estudios marcados al ingreso aparecen en el caso y el médico agrega otros", async () => {
    const { medico, caseId } = await setup([{ type: "laboratorio", reason: "Hemograma" }]);
    await medico.as.mutation(api.studies.request, { caseId, type: "rayos_x", reason: "Tórax" });
    const d = await medico.as.query(api.cases.get, { caseId });
    expect(d.studies.map((s: any) => [s.type, !!s.atIntake])).toEqual([
      ["laboratorio", true],
      ["rayos_x", false],
    ]);
  });

  it("la cirugía pide autorización y no se inicia sin ella", async () => {
    const { gerente, medico, otro, caseId } = await setup();
    await expect(
      otro.as.mutation(api.surgeries.propose, { caseId, procedure: "Enterotomía" }),
    ).rejects.toThrow(/asignado/);
    const surgeryId = await medico.as.mutation(api.surgeries.propose, { caseId, procedure: "Enterotomía" });
    let d = await medico.as.query(api.cases.get, { caseId });
    const s = d.surgeries[0]!;
    expect(s.status).toBe("propuesta");
    expect(s.surgeonIdName).toBe("Medico");
    const service = d.services.find((x: any) => x._id === s.serviceId)!;
    expect(service.authorization).toBe("pendiente");
    await expect(
      medico.as.mutation(api.surgeries.update, { surgeryId, status: "en_curso" }),
    ).rejects.toThrow(/autorizada/);
    await gerente.as.mutation(api.services.setAuthorization, {
      serviceId: s.serviceId!, authorization: "autorizado", note: "Por teléfono",
    });
    await medico.as.mutation(api.surgeries.update, { surgeryId, status: "realizada", result: "Sin complicaciones" });
    d = await medico.as.query(api.cases.get, { caseId });
    expect(d.surgeries[0].status).toBe("realizada");
    expect(d.services.find((x: any) => x._id === s.serviceId)!.performed).toBe(true);
    expect(d.events.some((e: any) => e.kind === "cirugia")).toBe(true);
  });
});
