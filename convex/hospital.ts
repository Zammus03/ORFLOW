import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { logEvent, managerIds, notify, petLabel, requireCaseWork, caseCode, clinicYear } from "./lib/access";
import { hospitalNoteKind } from "./schema";

export const NOTE_LABEL = {
  evolucion: "Evolución",
  alimentacion: "Alimentación",
  medicamento: "Medicamento",
  incidente: "Incidente",
  observacion: "Observación",
  reporte_dia: "Reporte de día",
  reporte_noche: "Reporte nocturno",
} as const;

/** Resumen de cómo está el paciente internado ahora. */
export const saveSummary = mutation({
  args: {
    caseId: v.id("cases"),
    estado: v.optional(v.string()),
    alimentacion: v.optional(v.string()),
    medicamentos: v.optional(v.string()),
    observaciones: v.optional(v.string()),
  },
  handler: async (ctx, { caseId, ...fields }) => {
    const { actor } = await requireCaseWork(ctx, caseId, "registrarHospital");
    const hospital = Object.fromEntries(
      Object.entries(fields).filter(([, val]) => val?.trim()).map(([k, val]) => [k, val!.trim()]),
    );
    await ctx.db.patch(caseId, { hospital });
    await logEvent(ctx, actor, caseId, "Actualizó el estado de hospitalización", undefined, "hospitalizacion");
  },
});

export const addNote = mutation({
  args: { caseId: v.id("cases"), kind: hospitalNoteKind, text: v.string() },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "registrarHospital");
    if (!args.text.trim()) throw new ConvexError("Escribe la nota.");
    await ctx.db.insert("hospitalNotes", {
      caseId: c._id,
      kind: args.kind,
      text: args.text.trim(),
      authorId: actor.userId,
    });
    await logEvent(ctx, actor, c._id, `${NOTE_LABEL[args.kind]} de hospitalización`, undefined, "hospitalizacion");
    // Un incidente se avisa al médico del caso y a gerencia.
    if (args.kind === "incidente") {
      const pet = await ctx.db.get(c.petId);
      await notify(
        ctx,
        actor,
        [c.medicoId, ...(await managerIds(ctx))],
        `Incidente en hospitalización: ${petLabel(pet?.name, c.code ?? caseCode(clinicYear(c._creationTime), c.folio))}`,
        c._id,
      );
    }
  },
});
