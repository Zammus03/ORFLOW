/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const none = {};

async function setup() {
  const t = convexTest(schema, modules);
  const make = async (name: string, role: "gerente" | "medico" | "asistente") => {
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
  const asistente = await make("Asistente", "asistente");
  const caseId = await gerente.as.mutation(api.cases.create, {
    owner: { name: "Ana" },
    pet: { name: "Toby", species: "Perro", ageApprox: false, microchip: "no", sex: "macho" },
    reason: "Cojera",
    shift: "dia",
    priority: "alta",
    sdComments: "Revisado en San Diego, posible ligamento",
    medicoId: medico.userId,
    services: [],
  });
  return { t, gerente, medico, otro, asistente, caseId };
}

describe("caso", () => {
  it("lleva código OV_año_consecutivo, prioridad, estado e info de San Diego", async () => {
    const { gerente, medico, caseId } = await setup();
    const d = await medico.as.query(api.cases.get, { caseId });
    expect(d.case.code).toMatch(/^OV_\d{4}_0001$/);
    expect(d.case.priority).toBe("alta");
    expect(d.case.clinicalStatus).toBe("pendiente");
    expect(d.case.sdComments).toContain("San Diego");
    expect(d.pet?.sex).toBe("macho");
    const c2 = await gerente.as.mutation(api.cases.create, {
      ownerId: d.owner!._id, petId: d.pet!._id, reason: "Control", shift: "dia", services: [],
    });
    expect((await gerente.as.query(api.cases.get, { caseId: c2 })).case.code).toMatch(/_0002$/);
  });

  it("solo el médico asignado o gerencia cambian el estado clínico", async () => {
    const { gerente, medico, otro, caseId } = await setup();
    await medico.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "en_tratamiento" });
    await expect(
      otro.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "listo" }),
    ).rejects.toThrow(/asignado/);
    await gerente.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "hospitalizado" });
    const inbox = await gerente.as.query(api.cases.inbox, {});
    expect(inbox.hospitalizados.map((c: any) => c._id)).toEqual([caseId]);
  });

  it("se pueden corregir los datos del paciente", async () => {
    const { gerente, medico, caseId } = await setup();
    const pet = { name: "Toby", species: "Perro", ageYears: 4, ageApprox: true, microchip: "no" as const, sex: "macho" as const };
    await expect(
      medico.as.mutation(api.cases.updatePatient, { caseId, owner: { name: "Ana" }, pet }),
    ).rejects.toThrow(/permiso/);
    await gerente.as.mutation(api.cases.updatePatient, { caseId, owner: { name: "Ana Pérez", phone: "619" }, pet });
    const d = await gerente.as.query(api.cases.get, { caseId });
    expect(d.owner?.name).toBe("Ana Pérez");
    expect(d.pet?.ageYears).toBe(4);
  });
});

describe("estudios e interconsultas", () => {
  it("el asistente registra resultados; el estudio aparece como pendiente", async () => {
    const { gerente, medico, asistente, otro, caseId } = await setup();
    const studyId = await medico.as.mutation(api.studies.request, { caseId, type: "rayos_x", reason: "Rodilla" });
    await expect(
      otro.as.mutation(api.studies.request, { caseId, type: "laboratorio", reason: "x" }),
    ).rejects.toThrow(/asignado/);
    expect((await gerente.as.query(api.cases.inbox, {})).estudios[0].count).toBe(1);
    await expect(
      asistente.as.mutation(api.studies.update, { studyId, status: "con_resultado" }),
    ).rejects.toThrow(/resultado/);
    await asistente.as.mutation(api.studies.update, { studyId, status: "con_resultado", result: "Sin fractura" });
    expect((await gerente.as.query(api.cases.inbox, {})).estudios).toHaveLength(0);

    const extId = await gerente.as.mutation(api.externals.request, {
      caseId, category: "especialista", service: "Ortopedista", provider: "Dr. López", reason: "Segunda opinión",
    });
    await gerente.as.mutation(api.externals.update, { externalId: extId, status: "enviado", provider: "Dr. López" });
    const d = await medico.as.query(api.cases.get, { caseId });
    expect(d.studies[0].result).toBe("Sin fractura");
    expect(d.externals[0].status).toBe("enviado");
  });
});

describe("recetas y reportes", () => {
  it("la receta pide dosis, frecuencia y duración", async () => {
    const { gerente, medico, caseId } = await setup();
    const item = { medication: "Meloxicam", dose: "0.1 mg/kg", frequency: "c/24h", duration: "5 días" };
    await expect(
      medico.as.mutation(api.prescriptions.create, { caseId, items: [{ ...item, duration: "" }] }),
    ).rejects.toThrow(/duración/);
    await expect(gerente.as.mutation(api.prescriptions.create, { caseId, items: [item] })).rejects.toThrow(/permiso/);
    await medico.as.mutation(api.prescriptions.create, { caseId, items: [item], indications: "Con comida" });
    expect((await medico.as.query(api.cases.get, { caseId })).prescriptions).toHaveLength(1);
  });

  it("el reporte con video pasa por el manager y aprobado queda fijo", async () => {
    const { t, gerente, medico, caseId } = await setup();
    const reportId = await medico.as.mutation(api.reports.create, { caseId, type: "diagnostico", body: "" });
    await expect(medico.as.mutation(api.reports.submit, { reportId })).rejects.toThrow(/vacío/);
    const video = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "video/mp4" })));
    await medico.as.mutation(api.clinical.saveMedia, { caseId, storageId: video, description: "Marcha", target: { reportId } });
    await medico.as.mutation(api.reports.submit, { reportId });
    await expect(
      medico.as.mutation(api.reports.update, { reportId, body: "x", type: "diagnostico" }),
    ).rejects.toThrow(/revisión/);
    const inbox = await gerente.as.query(api.cases.inbox, {});
    expect(inbox.reports.map((r: any) => r._id)).toEqual([reportId]);
    await expect(medico.as.mutation(api.reports.review, { reportId, decision: "aprobar" })).rejects.toThrow(/permiso/);
    await expect(gerente.as.mutation(api.reports.review, { reportId, decision: "devolver" })).rejects.toThrow(/corregir/);
    await gerente.as.mutation(api.reports.review, { reportId, decision: "devolver", note: "Agrega diagnóstico" });
    await medico.as.mutation(api.reports.update, { reportId, body: "Ruptura de ligamento", type: "diagnostico" });
    await medico.as.mutation(api.reports.submit, { reportId });
    await gerente.as.mutation(api.reports.review, { reportId, decision: "aprobar" });
    const pdf = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "application/pdf" })));
    await expect(
      medico.as.mutation(api.clinical.saveMedia, { caseId, storageId: pdf, description: "", target: { reportId } }),
    ).rejects.toThrow(/ya se envió/);
  });

  it("solo el médico asignado llena anamnesis y examen; otros archivos se rechazan", async () => {
    const { t, gerente, medico, otro, caseId } = await setup();
    await medico.as.mutation(api.clinical.saveHistory, { caseId, history: { inicio: " Hace 3 días ", vacunas: "" } });
    await expect(otro.as.mutation(api.clinical.saveExam, { caseId, exam: { peso: "10" } })).rejects.toThrow(/asignado/);
    await expect(gerente.as.mutation(api.clinical.saveExam, { caseId, exam: { peso: "10" } })).rejects.toThrow(/permiso/);
    expect((await gerente.as.query(api.cases.get, { caseId })).case.history).toEqual({ inicio: "Hace 3 días" });
    const zip = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "application/zip" })));
    await expect(
      medico.as.mutation(api.clinical.saveMedia, { caseId, storageId: zip, description: "", target: none }),
    ).rejects.toThrow(/videos, fotos o PDF/);
  });
});

describe("avisos, autorizaciones, hospitalización y envío", () => {
  it("el médico recibe aviso al asignarle un caso y cuando cambia una autorización", async () => {
    const { gerente, medico, caseId } = await setup();
    let mine = await medico.as.query(api.notifications.mine, {});
    expect(mine.items[0].text).toMatch(/Te asignaron a Toby/);
    await medico.as.mutation(api.services.add, { caseId, name: "Cirugía", requiresAuth: true, reason: "Ligamento" });
    const pending = await gerente.as.query(api.services.pending, {});
    expect(pending).toHaveLength(1);
    expect(pending[0].reason).toBe("Ligamento");
    expect((await gerente.as.query(api.notifications.mine, {})).unreadCount).toBe(1);
    await gerente.as.mutation(api.services.setAuthorization, { serviceId: pending[0]._id, authorization: "en_conversacion", note: "Lo piensa" });
    expect(await gerente.as.query(api.services.pending, {})).toHaveLength(1);
    await gerente.as.mutation(api.services.setAuthorization, { serviceId: pending[0]._id, authorization: "autorizado", note: "Aprobado por teléfono" });
    expect(await gerente.as.query(api.services.pending, {})).toHaveLength(0);
    mine = await medico.as.query(api.notifications.mine, {});
    expect(mine.items[0].text).toMatch(/Cirugía de Toby.*autorizado/);
    await medico.as.mutation(api.notifications.markRead, {});
    expect((await medico.as.query(api.notifications.mine, {})).unreadCount).toBe(0);
  });

  it("hospitalización con evolución; un incidente avisa al manager", async () => {
    const { gerente, medico, asistente, caseId } = await setup();
    await medico.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "hospitalizado" });
    await medico.as.mutation(api.hospital.saveSummary, { caseId, estado: "Estable", alimentacion: "Ayuno" });
    await asistente.as.mutation(api.hospital.addNote, { caseId, kind: "reporte_noche", text: "Durmió bien" });
    const before = (await gerente.as.query(api.notifications.mine, {})).unreadCount;
    await asistente.as.mutation(api.hospital.addNote, { caseId, kind: "incidente", text: "Se quitó la vía" });
    expect((await gerente.as.query(api.notifications.mine, {})).unreadCount).toBe(before + 1);
    const d = await gerente.as.query(api.cases.get, { caseId });
    expect(d.case.hospital).toEqual({ estado: "Estable", alimentacion: "Ayuno" });
    expect(d.hospitalNotes.map((n: any) => n.kind)).toEqual(["reporte_noche", "incidente"]);
    expect(d.events.some((e: any) => e.kind === "hospitalizacion")).toBe(true);
  });

  it("el manager prepara el mensaje, aprueba y registra el envío", async () => {
    const { gerente, medico, caseId } = await setup();
    const reportId = await medico.as.mutation(api.reports.create, { caseId, type: "evolucion", body: "Va bien" });
    await medico.as.mutation(api.reports.submit, { reportId });
    await expect(gerente.as.mutation(api.reports.markSent, { reportId })).rejects.toThrow(/aprueba/);
    await gerente.as.mutation(api.reports.managerEdit, { reportId, body: "Va muy bien", ownerMessage: "Hola Ana" });
    await gerente.as.mutation(api.reports.review, { reportId, decision: "aprobar" });
    await expect(
      gerente.as.mutation(api.reports.managerEdit, { reportId, body: "otro", ownerMessage: "Hola" }),
    ).rejects.toThrow(/en revisión/);
    expect((await gerente.as.query(api.cases.inbox, {})).porEnviar).toHaveLength(1);
    await gerente.as.mutation(api.reports.markSent, { reportId });
    const d = await gerente.as.query(api.cases.get, { caseId });
    expect(d.reports[0].body).toBe("Va muy bien");
    expect(d.reports[0].sentAt).toBeTypeOf("number");
    expect((await gerente.as.query(api.cases.inbox, {})).porEnviar).toHaveLength(0);
    expect((await medico.as.query(api.notifications.mine, {})).items[0].text).toMatch(/Aprobó tu reporte/);
  });

  it("el tablero dice qué hace cada médico", async () => {
    const { gerente, medico, caseId } = await setup();
    let board = await gerente.as.query(api.cases.doctorsBoard, {});
    const row = (): any => board.find((b: any) => b.name === "Medico");
    expect(row().current).toBeNull();
    expect(row().next._id).toBe(caseId);
    await medico.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "en_tratamiento" });
    board = await gerente.as.query(api.cases.doctorsBoard, {});
    expect(row().current._id).toBe(caseId);
    expect(row().since).toBeTypeOf("number");
    await expect(medico.as.query(api.cases.doctorsBoard, {})).rejects.toThrow(/permiso/);
  });
});

describe("administración y auditoría", () => {
  it("estadísticas y auditoría solo para el administrador", async () => {
    const { t, gerente, medico, caseId } = await setup();
    const adminId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { name: "Admin", email: "admin@t.mx" });
      await ctx.db.insert("profiles", { userId: id, name: "Admin", role: "admin", active: true });
      return id;
    });
    const admin = t.withIdentity({ subject: `${adminId}|s` });
    await expect(gerente.as.query(api.admin.stats, { days: 30 })).rejects.toThrow(/permiso/);

    await medico.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "en_tratamiento" });
    await medico.as.mutation(api.cases.setClinicalStatus, { caseId, clinicalStatus: "listo" });
    const stats = await admin.query(api.admin.stats, { days: 7 });
    expect(stats.totalCases).toBe(1);
    expect(stats.perDay.reduce((a: number, d: any) => a + d.n, 0)).toBe(1);
    expect(stats.perDoctor).toEqual([{ name: "Medico", n: 1 }]);
    expect(stats.readyCount).toBe(1);

    const profiles = await admin.query(api.users.list, {});
    const med = profiles.find((p: any) => p.name === "Medico")!;
    await admin.mutation(api.users.updateName, { profileId: med._id, name: "Dr. López" });
    await admin.mutation(api.users.setRole, { profileId: med._id, role: "medico", active: false });

    const audit = await admin.query(api.admin.audit, { days: 1 });
    expect(audit[0].what).toMatch(/desactivó/);
    expect(audit.some((r: any) => r.who === "Dr. López" && r.what === "Marcó al paciente como listo" && r.patient.startsWith("Toby"))).toBe(true);
    const onlyGerente = await admin.query(api.admin.audit, { days: 1, userId: gerente.userId });
    expect(onlyGerente.every((r: any) => r.who === "Gerente")).toBe(true);
  });

  it("el médico recibe aviso de un comentario nuevo y gerencia de una emergencia", async () => {
    const { gerente, medico, caseId } = await setup();
    await gerente.as.mutation(api.cases.addComment, { caseId, text: "El dueño llamó" });
    expect((await medico.as.query(api.notifications.mine, {})).items[0].text).toMatch(/Nuevo comentario/);
    await medico.as.mutation(api.cases.setPriority, { caseId, priority: "urgente" });
    expect((await gerente.as.query(api.notifications.mine, {})).items[0].text).toMatch(/Emergencia/);
  });
});
