import { ConvexError, v } from "convex/values";
import { mutation, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { logEvent, requireCaseWork, requirePermission } from "./lib/access";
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
    await logEvent(ctx, actor, c._id, `Empezó un reporte de ${REPORT_TYPE_LABEL[args.type].toLowerCase()}`);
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
    await logEvent(ctx, actor, r.caseId, `Envió a revisión el reporte de ${REPORT_TYPE_LABEL[r.type].toLowerCase()}`);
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
    const label = { aprobar: "Aprobó", devolver: "Devolvió", reabrir: "Reabrió" }[decision];
    await logEvent(
      ctx,
      actor,
      r.caseId,
      `${label} el reporte de ${REPORT_TYPE_LABEL[r.type].toLowerCase()}${note?.trim() ? `: ${note.trim()}` : ""}`,
    );
  },
});
