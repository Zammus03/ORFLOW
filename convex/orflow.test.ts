/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

type Role = "admin" | "gerente" | "medico" | "asistente";

async function setup() {
  const t = convexTest(schema, modules);
  const make = async (name: string, role: Role) => {
    const userId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { name, email: `${name}@test.mx` });
      await ctx.db.insert("profiles", { userId: id, name, role, active: true });
      return id;
    });
    return { userId, as: t.withIdentity({ subject: `${userId}|session`, name }) };
  };
  const admin = await make("Admin", "admin");
  const gerente = await make("Gerente", "gerente");
  const medico = await make("Medico", "medico");
  const otroMedico = await make("Otro", "medico");
  const asistente = await make("Asistente", "asistente");
  return { t, admin, gerente, medico, otroMedico, asistente };
}

const pet = {
  name: "Firulais",
  species: "Perro",
  ageYears: 3,
  ageApprox: true,
  microchip: "desconocido" as const,
};

describe("perfiles", () => {
  it("la primera persona queda como admin y las demás esperan rol", async () => {
    const t = convexTest(schema, modules);
    const [a, b] = await t.run(async (ctx) => [
      await ctx.db.insert("users", { email: "a@x.mx" }),
      await ctx.db.insert("users", { email: "b@x.mx" }),
    ]);
    const asA = t.withIdentity({ subject: `${a}|s` });
    const asB = t.withIdentity({ subject: `${b}|s` });
    await asA.mutation(api.users.ensureProfile, {});
    await asB.mutation(api.users.ensureProfile, {});
    expect((await asA.query(api.users.me, {}))?.role).toBe("admin");
    expect((await asB.query(api.users.me, {}))?.role).toBe(null);
    await expect(asB.query(api.cases.list, { status: "abierto" })).rejects.toThrow(/rol/);
  });
});

describe("casos y permisos", () => {
  it("gerente crea y asigna; el médico solo ve sus casos", async () => {
    const { gerente, medico, otroMedico } = await setup();
    const caseId = await gerente.as.mutation(api.cases.create, {
      owner: { name: "Ana López" },
      pet,
      shift: "dia" as const, reason: "Vómito",
      medicoId: medico.userId,
      services: [{ name: "Rayos X", requiresAuth: true }],
    });
    const mine = await medico.as.query(api.cases.list, { status: "abierto" });
    expect(mine.map((c: any) => c._id)).toEqual([caseId]);
    expect(mine[0].folio).toBe(1);
    expect(await otroMedico.as.query(api.cases.list, { status: "abierto" })).toEqual([]);
    await expect(otroMedico.as.query(api.cases.get, { caseId })).rejects.toThrow(/asignado/);
  });

  it("el asistente registra pero no asigna ni autoriza", async () => {
    const { asistente, medico } = await setup();
    await expect(
      asistente.as.mutation(api.cases.create, {
        owner: { name: "X" }, pet, shift: "dia" as const, reason: "Y", medicoId: medico.userId, services: [],
      }),
    ).rejects.toThrow(/permiso/);
    const caseId = await asistente.as.mutation(api.cases.create, {
      owner: { name: "X" }, pet, shift: "dia" as const, reason: "Y", services: [],
    });
    await expect(
      asistente.as.mutation(api.cases.assign, { caseId, medicoId: medico.userId }),
    ).rejects.toThrow(/permiso/);
  });

  it("solicitado no es autorizado y autorizado no es realizado", async () => {
    const { gerente, medico } = await setup();
    const caseId = await gerente.as.mutation(api.cases.create, {
      owner: { name: "Ana" }, pet, shift: "dia" as const, reason: "Cojera", medicoId: medico.userId,
      services: [{ name: "Cirugía", requiresAuth: true }],
    });
    const detail = await medico.as.query(api.cases.get, { caseId });
    const serviceId = detail.services[0]._id;

    // El médico no puede realizar algo pendiente ni autorizarlo él mismo.
    await expect(
      medico.as.mutation(api.services.setPerformed, { serviceId, performed: true }),
    ).rejects.toThrow(/autorizado/);
    await expect(
      medico.as.mutation(api.services.setAuthorization, { serviceId, authorization: "autorizado", note: "x" }),
    ).rejects.toThrow(/permiso/);

    // Gerencia necesita anotar cómo respondió el propietario.
    await expect(
      gerente.as.mutation(api.services.setAuthorization, { serviceId, authorization: "autorizado" }),
    ).rejects.toThrow(/respondió/);
    await gerente.as.mutation(api.services.setAuthorization, {
      serviceId, authorization: "autorizado", note: "Llamada 10:30",
    });
    let s = (await medico.as.query(api.cases.get, { caseId })).services[0];
    expect(s.authorization).toBe("autorizado");
    expect(s.performed).toBe(false);

    // Gerencia no marca realizados; el médico asignado sí.
    await expect(
      gerente.as.mutation(api.services.setPerformed, { serviceId, performed: true }),
    ).rejects.toThrow(/permiso/);
    await medico.as.mutation(api.services.setPerformed, { serviceId, performed: true });
    const after = await medico.as.query(api.cases.get, { caseId });
    expect(after.services[0].performed).toBe(true);
    expect(after.services[0].performedByName).toBe("Medico");
    expect(after.events.length).toBeGreaterThanOrEqual(4);

    // Ya realizado, la autorización queda fija.
    await expect(
      gerente.as.mutation(api.services.setAuthorization, { serviceId, authorization: "rechazado", note: "x" }),
    ).rejects.toThrow(/ya se realizó/);
  });

  it("un servicio que pide el médico queda pendiente aunque diga que no requiere", async () => {
    const { gerente, medico } = await setup();
    const caseId = await gerente.as.mutation(api.cases.create, {
      owner: { name: "Ana" }, pet, shift: "dia" as const, reason: "Control", medicoId: medico.userId, services: [],
    });
    await medico.as.mutation(api.services.add, { caseId, name: "Ultrasonido", requiresAuth: false });
    const d = await gerente.as.query(api.cases.get, { caseId });
    expect(d.services[0].authorization).toBe("pendiente");
  });

  it("no se duplica la mascota de un propietario existente y el folio avanza", async () => {
    const { gerente } = await setup();
    const c1 = await gerente.as.mutation(api.cases.create, {
      owner: { name: "Ana" }, pet, shift: "dia" as const, reason: "1", services: [],
    });
    const d1 = await gerente.as.query(api.cases.get, { caseId: c1 });
    const c2 = await gerente.as.mutation(api.cases.create, {
      ownerId: d1.owner!._id, petId: d1.pet!._id, shift: "dia" as const, reason: "2", services: [],
    });
    const d2 = await gerente.as.query(api.cases.get, { caseId: c2 });
    expect(d2.pet!._id).toBe(d1.pet!._id);
    expect(d2.case.folio).toBe(2);
  });

  it("solo admin cambia roles y no puede quitarse a sí mismo", async () => {
    const { admin, gerente } = await setup();
    await expect(gerente.as.query(api.users.list, {})).rejects.toThrow(/permiso/);
    const profiles = await admin.as.query(api.users.list, {});
    const mine = profiles.find((p: any) => p.userId === admin.userId)!;
    await expect(
      admin.as.mutation(api.users.setRole, { profileId: mine._id, role: "gerente", active: true }),
    ).rejects.toThrow(/propio/);
  });

  it("los casos se separan por turno y gerencia puede pasarlos al otro", async () => {
    const { gerente, medico } = await setup();
    const base = { owner: { name: "Ana" }, pet, services: [], medicoId: medico.userId };
    const dia = await gerente.as.mutation(api.cases.create, { ...base, shift: "dia", reason: "A" });
    const noche = await gerente.as.mutation(api.cases.create, { ...base, shift: "noche", reason: "B" });
    const ids = async (as: any, shift?: "dia" | "noche") =>
      (await as.query(api.cases.list, { status: "abierto", shift })).map((c: any) => c._id);
    expect(await ids(gerente.as, "noche")).toEqual([noche]);
    expect(await ids(gerente.as, "dia")).toEqual([dia]);
    expect((await ids(gerente.as)).length).toBe(2);
    await expect(
      medico.as.mutation(api.cases.setShift, { caseId: noche, shift: "dia" }),
    ).rejects.toThrow(/permiso/);
    await gerente.as.mutation(api.cases.setShift, { caseId: noche, shift: "dia" });
    expect((await ids(medico.as, "dia")).length).toBe(2);
    const d = await gerente.as.query(api.cases.get, { caseId: noche });
    expect(d.events.some((e: any) => e.action.includes("turno de día"))).toBe(true);
  });
});
