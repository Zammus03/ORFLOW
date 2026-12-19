import { ConvexError, v } from "convex/values";
import { mutation, MutationCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { Actor, logEvent, requireCaseAccess, requirePermission } from "./lib/access";
import { exam, history } from "./schema";

const MAX_MEDIA_BYTES = 500 * 1024 * 1024;

/**
 * La parte clínica la escribe el médico asignado (o un admin). Una vez que
 * gerencia aprueba el reporte queda fija, para que lo que se compartió con el
 * propietario no cambie después.
 */
async function requireClinicalEdit(ctx: MutationCtx, caseId: Id<"cases">) {
  const actor = await requirePermission(ctx, "registrarClinica");
  const c = await requireCaseAccess(ctx, actor, caseId);
  if (actor.role === "medico" && c.medicoId !== actor.userId) {
    throw new ConvexError("Este caso no está asignado a ti.");
  }
  if (c.reportStatus === "aprobado") {
    throw new ConvexError("El reporte ya fue aprobado; pide a gerencia que lo reabra para cambiarlo.");
  }
  return { actor, c };
}

function clean<T extends Record<string, string | undefined>>(o: T): T {
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(o)) if (val?.trim()) out[k] = val.trim();
  return out as T;
}

export const saveHistory = mutation({
  args: { caseId: v.id("cases"), history, anamnesis: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { actor } = await requireClinicalEdit(ctx, args.caseId);
    await ctx.db.patch(args.caseId, {
      history: clean(args.history),
      anamnesis: args.anamnesis?.trim() || undefined,
    });
    await logEvent(ctx, actor, args.caseId, "Actualizó la anamnesis");
  },
});

export const saveExam = mutation({
  args: { caseId: v.id("cases"), exam },
  handler: async (ctx, args) => {
    const { actor } = await requireClinicalEdit(ctx, args.caseId);
    await ctx.db.patch(args.caseId, { exam: clean(args.exam) });
    await logEvent(ctx, actor, args.caseId, "Actualizó el examen físico");
  },
});

export const generateUploadUrl = mutation({
  args: { caseId: v.id("cases") },
  handler: async (ctx, { caseId }) => {
    await requireClinicalEdit(ctx, caseId);
    return await ctx.storage.generateUploadUrl();
  },
});

export const saveMedia = mutation({
  args: { caseId: v.id("cases"), storageId: v.id("_storage"), description: v.string() },
  handler: async (ctx, args) => {
    let actor: Actor;
    try {
      ({ actor } = await requireClinicalEdit(ctx, args.caseId));
    } catch (e) {
      await ctx.storage.delete(args.storageId);
      throw e;
    }
    const meta = await ctx.db.system.get(args.storageId);
    if (!meta) throw new ConvexError("No se encontró el archivo subido.");
    const type = meta.contentType ?? "";
    if (!type.startsWith("video/") && !type.startsWith("image/")) {
      await ctx.storage.delete(args.storageId);
      throw new ConvexError("Solo se pueden subir videos o fotos.");
    }
    if (meta.size > MAX_MEDIA_BYTES) {
      await ctx.storage.delete(args.storageId);
      throw new ConvexError("El archivo pesa más de 500 MB. Recórtalo o comprímelo.");
    }
    const id = await ctx.db.insert("media", {
      caseId: args.caseId,
      storageId: args.storageId,
      uploadedBy: actor.userId,
      description: args.description.trim(),
      contentType: type,
      size: meta.size,
    });
    await logEvent(ctx, actor, args.caseId, `Subió ${type.startsWith("video/") ? "un video" : "una foto"}${args.description.trim() ? `: ${args.description.trim()}` : ""}`);
    return id;
  },
});

export const deleteMedia = mutation({
  args: { mediaId: v.id("media") },
  handler: async (ctx, { mediaId }) => {
    const m = await ctx.db.get(mediaId);
    if (!m) throw new ConvexError("El archivo ya no existe.");
    const { actor } = await requireClinicalEdit(ctx, m.caseId);
    await ctx.storage.delete(m.storageId);
    await ctx.db.delete(mediaId);
    await logEvent(ctx, actor, m.caseId, `Borró ${m.contentType.startsWith("video/") ? "un video" : "una foto"}${m.description ? `: ${m.description}` : ""}`);
  },
});

/** El médico manda el reporte a revisión de gerencia. */
export const submitReport = mutation({
  args: { caseId: v.id("cases") },
  handler: async (ctx, { caseId }) => {
    const { actor, c } = await requireClinicalEdit(ctx, caseId);
    if (!c.exam?.hallazgos && !c.exam?.diagnostico) {
      throw new ConvexError("Llena al menos los hallazgos o el diagnóstico del examen físico.");
    }
    await ctx.db.patch(caseId, { reportStatus: "en_revision" });
    await logEvent(ctx, actor, caseId, "Envió el reporte a revisión");
  },
});

/** Gerencia aprueba, devuelve con observaciones o reabre el reporte. */
export const reviewReport = mutation({
  args: {
    caseId: v.id("cases"),
    decision: v.union(v.literal("aprobar"), v.literal("devolver"), v.literal("reabrir")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { caseId, decision, note }) => {
    const actor = await requirePermission(ctx, "revisarReporte");
    const c: Doc<"cases"> | null = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("El caso no existe.");
    if (decision === "aprobar" && c.reportStatus !== "en_revision") {
      throw new ConvexError("El médico todavía no envía este reporte a revisión.");
    }
    if (decision === "devolver" && !note?.trim()) {
      throw new ConvexError("Escribe qué hay que corregir.");
    }
    await ctx.db.patch(caseId, {
      reportStatus: decision === "aprobar" ? "aprobado" : "borrador",
      reportReviewedBy: actor.userId,
      reportReviewedAt: Date.now(),
      reportReviewNote: note?.trim() || undefined,
    });
    const label = {
      aprobar: "Aprobó el reporte",
      devolver: "Devolvió el reporte para corregir",
      reabrir: "Reabrió el reporte",
    }[decision];
    await logEvent(ctx, actor, caseId, `${label}${note?.trim() ? `: ${note.trim()}` : ""}`);
  },
});
