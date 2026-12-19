import { ConvexError, v } from "convex/values";
import { mutation, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { caseCode, clinicYear, logEvent, managerIds, notify, petLabel, requireCaseWork, requirePermission } from "./lib/access";
import { Doc } from "./_generated/dataModel";
import { reportType } from "./schema";

export const REPORT_TYPE_LABEL = {
  diagnostico: "Diagnóstico",
  evolucion: "Evolución",
  hospitalizacion: "Hospitalización",
  resultado_estudio: "Resultado de estudio",
  procedimiento: "Procedimiento",
  seguimiento: "Seguimiento",
  general: "Reporte general",
} as const;

/** El médico escribe un reporte; queda en borrador hasta que lo envía. */
export const create = mutation({
  args: {
    caseId: v.id("cases"),
    type: reportType,
    body: v.string(),
    studyId: v.optional(v.id("studies")),
  },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "registrarClinica");
    if (args.studyId) {
      const s = await ctx.db.get(args.studyId);
      if (!s || s.caseId !== c._id) throw new ConvexError("Ese estudio no es de este caso.");
    }
    const id = await ctx.db.insert("reports", {
      caseId: c._id,
      type: args.type,
      body: args.body.trim(),
      authorId: actor.userId,
      studyId: args.studyId,
      status: "borrador",
    });
    await logEvent(ctx, actor, c._id, `Empezó un reporte de ${REPORT_TYPE_LABEL[args.type].toLowerCase()}`, undefined, args.type === "diagnostico" ? "diagnostico" : "reporte");
    return id;
  },
});

async function editableReport(ctx: MutationCtx, reportId: Id<"reports">) {
  const r = await ctx.db.get(reportId);
  if (!r) throw new ConvexError("El reporte no existe.");
  const { actor } = await requireCaseWork(ctx, r.caseId, "registrarClinica");
  if (r.status === "aprobado") throw new ConvexError("El reporte ya fue aprobado y no se puede cambiar.");
  if (r.status === "en_revision") throw new ConvexError("El reporte está en revisión del manager.");
  return { actor, r };
}

export const update = mutation({
  args: { reportId: v.id("reports"), body: v.string(), type: reportType },
  handler: async (ctx, args) => {
    const { r } = await editableReport(ctx, args.reportId);
    await ctx.db.patch(r._id, { body: args.body.trim(), type: args.type });
  },
});

export const submit = mutation({
  args: { reportId: v.id("reports") },
  handler: async (ctx, { reportId }) => {
    const { actor, r } = await editableReport(ctx, reportId);
    const files = await ctx.db
      .query("media")
      .withIndex("by_case", (q) => q.eq("caseId", r.caseId))
      .collect();
    if (!r.body && !files.some((m) => m.reportId === r._id)) {
      throw new ConvexError("El reporte está vacío: escribe algo o adjunta un video.");
    }
    await ctx.db.patch(r._id, { status: "en_revision", submittedAt: Date.now() });
    await logEvent(ctx, actor, r.caseId, `Envió a revisión el reporte de ${REPORT_TYPE_LABEL[r.type].toLowerCase()}`, undefined, "reporte");
    await notify(ctx, actor, await managerIds(ctx), `Reporte por revisar: ${REPORT_TYPE_LABEL[r.type]} de ${await label(ctx, r.caseId)}`, r.caseId);
  },
});

/** El manager aprueba o devuelve. La IA nunca aprueba ni envía nada. */
export const review = mutation({
  args: {
    reportId: v.id("reports"),
    decision: v.union(v.literal("aprobar"), v.literal("devolver"), v.literal("reabrir")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { reportId, decision, note }) => {
    const actor = await requirePermission(ctx, "revisarReporte");
    const r = await ctx.db.get(reportId);
    if (!r) throw new ConvexError("El reporte no existe.");
    if (decision !== "reabrir" && r.status !== "en_revision") {
      throw new ConvexError("Este reporte no está en revisión.");
    }
    if (decision === "reabrir" && r.status !== "aprobado") {
      throw new ConvexError("Solo se reabre un reporte aprobado.");
    }
    if (decision === "devolver" && !note?.trim()) throw new ConvexError("Escribe qué hay que corregir.");
    await ctx.db.patch(r._id, {
      status: decision === "aprobar" ? "aprobado" : "devuelto",
      reviewedBy: actor.userId,
      reviewedAt: Date.now(),
      reviewNote: note?.trim() || undefined,
    });
    const verb = { aprobar: "Aprobó", devolver: "Devolvió", reabrir: "Reabrió" }[decision];
    await logEvent(
      ctx,
      actor,
      r.caseId,
      `${verb} el reporte de ${REPORT_TYPE_LABEL[r.type].toLowerCase()}${note?.trim() ? `: ${note.trim()}` : ""}`,
      undefined,
      "reporte",
    );
    await notify(
      ctx,
      actor,
      [r.authorId],
      `${verb} tu reporte de ${REPORT_TYPE_LABEL[r.type].toLowerCase()} de ${await label(ctx, r.caseId)}${note?.trim() ? `: ${note.trim()}` : ""}`,
      r.caseId,
    );
  },
});

async function label(ctx: MutationCtx, caseId: Id<"cases">) {
  const c: Doc<"cases"> | null = await ctx.db.get(caseId);
  if (!c) return "";
  const pet = await ctx.db.get(c.petId);
  return petLabel(pet?.name, c.code ?? caseCode(clinicYear(c._creationTime), c.folio));
}

/**
 * El manager corrige el texto y prepara el mensaje para el propietario.
 * El texto del médico solo se corrige mientras está en revisión.
 */
export const managerEdit = mutation({
  args: { reportId: v.id("reports"), body: v.optional(v.string()), ownerMessage: v.string() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "revisarReporte");
    const r = await ctx.db.get(args.reportId);
    if (!r) throw new ConvexError("El reporte no existe.");
    if (r.sentAt) throw new ConvexError("Este reporte ya se envió al propietario.");
    if (args.body !== undefined && r.status !== "en_revision") {
      throw new ConvexError("El texto del médico solo se corrige mientras está en revisión.");
    }
    await ctx.db.patch(r._id, {
      ownerMessage: args.ownerMessage.trim() || undefined,
      ...(args.body !== undefined ? { body: args.body.trim() } : {}),
    });
    if (args.body !== undefined && args.body.trim() !== r.body) {
      await logEvent(ctx, actor, r.caseId, `Corrigió el reporte de ${REPORT_TYPE_LABEL[r.type].toLowerCase()}`);
    }
  },
});

/**
 * Registra que el manager ya le mandó el reporte al propietario (por
 * WhatsApp, correo o en persona). OrFlow no envía nada por su cuenta.
 */
export const markSent = mutation({
  args: { reportId: v.id("reports") },
  handler: async (ctx, { reportId }) => {
    const actor = await requirePermission(ctx, "revisarReporte");
    const r = await ctx.db.get(reportId);
    if (!r) throw new ConvexError("El reporte no existe.");
    if (r.status !== "aprobado") throw new ConvexError("Primero aprueba el reporte.");
    if (r.sentAt) return;
    await ctx.db.patch(r._id, { sentAt: Date.now(), sentBy: actor.userId });
    await logEvent(ctx, actor, r.caseId, `Envió al propietario el reporte de ${REPORT_TYPE_LABEL[r.type].toLowerCase()}`, undefined, "reporte");
  },
});
