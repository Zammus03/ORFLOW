/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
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
    pet: { name: "Toby", species: "Perro", ageApprox: false, microchip: "no" },
    reason: "Cojera",
    shift: "dia",
    medicoId: medico.userId,
    services: [],
  });
  return { t, gerente, medico, otro, caseId };
}

it("solo el médico asignado llena la parte clínica", async () => {
  const { gerente, medico, otro, caseId } = await setup();
  await medico.as.mutation(api.clinical.saveHistory, {
    caseId, history: { inicio: " Hace 3 días ", vacunas: "" }, anamnesis: "Cojea de la pata trasera",
  });
  await expect(
    otro.as.mutation(api.clinical.saveExam, { caseId, exam: { peso: "10" } }),
  ).rejects.toThrow(/asignado/);
  await expect(
    gerente.as.mutation(api.clinical.saveExam, { caseId, exam: { peso: "10" } }),
  ).rejects.toThrow(/permiso/);
  const d = await gerente.as.query(api.cases.get, { caseId });
  expect(d.case.history).toEqual({ inicio: "Hace 3 días" });
});

it("el reporte pasa por revisión de gerencia y aprobado queda fijo", async () => {
  const { gerente, medico, caseId } = await setup();
  await expect(medico.as.mutation(api.clinical.submitReport, { caseId })).rejects.toThrow(/hallazgos/);
  await medico.as.mutation(api.clinical.saveExam, { caseId, exam: { hallazgos: "Dolor en rodilla" } });
  await expect(
    gerente.as.mutation(api.clinical.reviewReport, { caseId, decision: "aprobar" }),
  ).rejects.toThrow(/todavía no/);
  await medico.as.mutation(api.clinical.submitReport, { caseId });
  await expect(
    medico.as.mutation(api.clinical.reviewReport, { caseId, decision: "aprobar" }),
  ).rejects.toThrow(/permiso/);
  await gerente.as.mutation(api.clinical.reviewReport, { caseId, decision: "aprobar" });
  await expect(
    medico.as.mutation(api.clinical.saveExam, { caseId, exam: { hallazgos: "otra cosa" } }),
  ).rejects.toThrow(/aprobado/);
  await gerente.as.mutation(api.clinical.reviewReport, { caseId, decision: "reabrir", note: "Falta peso" });
  await medico.as.mutation(api.clinical.saveExam, { caseId, exam: { hallazgos: "Dolor", peso: "12 kg" } });
  const d = await gerente.as.query(api.cases.get, { caseId });
  expect(d.case.reportStatus).toBe("borrador");
  expect(d.case.reportReviewNote).toBe("Falta peso");
});

it("el médico sube videos; otros archivos se rechazan", async () => {
  const { t, gerente, medico, otro, caseId } = await setup();
  const video = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "video/mp4" })));
  const pdf = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "application/pdf" })));
  await expect(
    otro.as.mutation(api.clinical.generateUploadUrl, { caseId }),
  ).rejects.toThrow(/asignado/);
  await medico.as.mutation(api.clinical.saveMedia, { caseId, storageId: video, description: "Marcha" });
  await expect(
    medico.as.mutation(api.clinical.saveMedia, { caseId, storageId: pdf, description: "" }),
  ).rejects.toThrow(/videos o fotos/);
  const d = await gerente.as.query(api.cases.get, { caseId });
  expect(d.media).toHaveLength(1);
  expect(d.media[0].description).toBe("Marcha");
  await medico.as.mutation(api.clinical.deleteMedia, { mediaId: d.media[0]._id });
  expect((await gerente.as.query(api.cases.get, { caseId })).media).toHaveLength(0);
});
