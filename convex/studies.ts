import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { caseCode, clinicYear, logEvent, managerIds, notify, petLabel, requireCaseWork } from "./lib/access";
import { studyStatus, studyType } from "./schema";

export const STUDY_LABEL = {
  laboratorio: "Laboratorio",
  rayos_x: "Rayos X",
  ultrasonido: "Ultrasonido",
  mri: "MRI",
  externo: "Estudio externo",
  especializado: "Estudio especializado",
} as const;

export const request = mutation({
  args: { caseId: v.id("cases"), type: studyType, reason: v.string() },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "gestionarEstudios");
    if (c.status !== "abierto") throw new ConvexError("El caso no está abierto.");
    if (!args.reason.trim()) throw new ConvexError("Escribe el motivo del estudio.");
    const id = await ctx.db.insert("studies", {
      caseId: c._id,
      type: args.type,
      reason: args.reason.trim(),
      requestedBy: actor.userId,
      status: "solicitado",
    });
    await logEvent(ctx, actor, c._id, `Solicitó ${STUDY_LABEL[args.type]}: ${args.reason.trim()}`, undefined, "estudio");
    return id;
  },
});

export const update = mutation({
  args: {
    studyId: v.id("studies"),
    status: studyStatus,
    result: v.optional(v.string()),
    comments: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const s = await ctx.db.get(args.studyId);
    if (!s) throw new ConvexError("El estudio no existe.");
    const { actor } = await requireCaseWork(ctx, s.caseId, "gestionarEstudios");
    if (args.status === "con_resultado" && !args.result?.trim()) {
      throw new ConvexError("Escribe el resultado (o adjunta el archivo y resume aquí).");
    }
    const gotResult = args.status === "con_resultado" && s.status !== "con_resultado";
    await ctx.db.patch(s._id, {
      status: args.status,
      result: args.result?.trim() || undefined,
      comments: args.comments?.trim() || undefined,
      ...(gotResult ? { resultBy: actor.userId, resultAt: Date.now() } : {}),
    });
    if (s.status !== args.status) {
      await logEvent(ctx, actor, s.caseId, `${STUDY_LABEL[s.type]}: ${args.status.replace("_", " ")}`, undefined, "estudio");
    }
    if (gotResult) {
      const c = await ctx.db.get(s.caseId);
      const pet = c && (await ctx.db.get(c.petId));
      if (c) {
        await notify(
          ctx,
          actor,
          [c.medicoId, s.requestedBy, ...(await managerIds(ctx))],
          `Resultado disponible: ${STUDY_LABEL[s.type]} de ${petLabel(pet?.name, c.code ?? caseCode(clinicYear(c._creationTime), c.folio))}`,
          c._id,
        );
      }
    }
  },
});
