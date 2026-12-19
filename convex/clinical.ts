import { ConvexError, v } from "convex/values";
import { mutation, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { logEvent, requireCaseWork } from "./lib/access";
import { exam, history } from "./schema";

const MAX_MEDIA_BYTES = 500 * 1024 * 1024;

function clean<T extends Record<string, string | undefined>>(o: T): T {
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(o)) if (val?.trim()) out[k] = val.trim();
  return out as T;
}

export const saveHistory = mutation({
  args: { caseId: v.id("cases"), history },
  handler: async (ctx, args) => {
    const { actor } = await requireCaseWork(ctx, args.caseId, "registrarClinica");
    await ctx.db.patch(args.caseId, { history: clean(args.history) });
    await logEvent(ctx, actor, args.caseId, "Actualizó la anamnesis", undefined, "consulta");
  },
});

export const saveExam = mutation({
  args: { caseId: v.id("cases"), exam },
  handler: async (ctx, args) => {
    const { actor } = await requireCaseWork(ctx, args.caseId, "registrarClinica");
    const exam = clean(args.exam);
    await ctx.db.patch(args.caseId, { exam });
    if (exam.peso) {
      const c = await ctx.db.get(args.caseId);
      if (c) await ctx.db.patch(c.petId, { weight: exam.peso });
    }
    await logEvent(ctx, actor, args.caseId, "Actualizó el examen físico", undefined, "consulta");
  },
});

const target = v.object({
  studyId: v.optional(v.id("studies")),
  externalId: v.optional(v.id("externals")),
  reportId: v.optional(v.id("reports")),
});
type Target = { studyId?: Id<"studies">; externalId?: Id<"externals">; reportId?: Id<"reports"> };

/**
 * Quién puede adjuntar dónde: a estudios e interconsultas, quien los gestiona
 * (incluidos asistentes); a reportes y al caso, el médico. Un reporte en
 * revisión o aprobado ya no cambia.
 */
async function requireAttach(ctx: MutationCtx, caseId: Id<"cases">, t: Target) {
  if (t.studyId || t.externalId) {
    const parent = t.studyId ? await ctx.db.get(t.studyId) : await ctx.db.get(t.externalId!);
    if (!parent || parent.caseId !== caseId) throw new ConvexError("No pertenece a este caso.");
    return await requireCaseWork(ctx, caseId, "gestionarEstudios");
  }
  const work = await requireCaseWork(ctx, caseId, "registrarClinica");
  if (t.reportId) {
    const r = await ctx.db.get(t.reportId);
    if (!r || r.caseId !== caseId) throw new ConvexError("El reporte no es de este caso.");
    if (r.status === "en_revision" || r.status === "aprobado") {
      throw new ConvexError("El reporte ya se envió; no se le pueden cambiar archivos.");
    }
  }
  return work;
}

export const generateUploadUrl = mutation({
  args: { caseId: v.id("cases"), target },
  handler: async (ctx, { caseId, target }) => {
    await requireAttach(ctx, caseId, target);
    return await ctx.storage.generateUploadUrl();
  },
});

function kindOf(type: string) {
  if (type.startsWith("video/")) return "un video";
  if (type.startsWith("image/")) return "una foto";
  return "un PDF";
}

export const saveMedia = mutation({
  args: { caseId: v.id("cases"), storageId: v.id("_storage"), description: v.string(), target },
  handler: async (ctx, args) => {
    let actor;
    try {
      ({ actor } = await requireAttach(ctx, args.caseId, args.target));
    } catch (e) {
      await ctx.storage.delete(args.storageId);
      throw e;
    }
    const meta = await ctx.db.system.get(args.storageId);
    if (!meta) throw new ConvexError("No se encontró el archivo subido.");
    const type = meta.contentType ?? "";
    if (!type.startsWith("video/") && !type.startsWith("image/") && type !== "application/pdf") {
      await ctx.storage.delete(args.storageId);
      throw new ConvexError("Solo se pueden subir videos, fotos o PDF.");
    }
    if (meta.size > MAX_MEDIA_BYTES) {
      await ctx.storage.delete(args.storageId);
      throw new ConvexError("El archivo pesa más de 500 MB. Recórtalo o comprímelo.");
    }
    const id = await ctx.db.insert("media", {
      caseId: args.caseId,
      ...args.target,
      storageId: args.storageId,
      uploadedBy: actor.userId,
      description: args.description.trim(),
      contentType: type,
      size: meta.size,
    });
    await logEvent(ctx, actor, args.caseId, `Subió ${kindOf(type)}${args.description.trim() ? `: ${args.description.trim()}` : ""}`);
    return id;
  },
});

export const deleteMedia = mutation({
  args: { mediaId: v.id("media") },
  handler: async (ctx, { mediaId }) => {
    const m = await ctx.db.get(mediaId);
    if (!m) throw new ConvexError("El archivo ya no existe.");
    const { actor } = await requireAttach(ctx, m.caseId, {
      studyId: m.studyId,
      externalId: m.externalId,
      reportId: m.reportId,
    });
    await ctx.storage.delete(m.storageId);
    await ctx.db.delete(mediaId);
    await logEvent(ctx, actor, m.caseId, `Borró ${kindOf(m.contentType)}${m.description ? `: ${m.description}` : ""}`);
  },
});
