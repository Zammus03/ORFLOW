import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { logEvent, requireCaseWork } from "./lib/access";
import { externalCategory, externalStatus } from "./schema";

export const request = mutation({
  args: {
    caseId: v.id("cases"),
    category: externalCategory,
    service: v.string(),
    provider: v.optional(v.string()),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "gestionarEstudios");
    if (!args.service.trim()) throw new ConvexError("Escribe qué se solicita.");
    if (!args.reason.trim()) throw new ConvexError("Escribe por qué se solicita.");
    const id = await ctx.db.insert("externals", {
      caseId: c._id,
      category: args.category,
      service: args.service.trim(),
      provider: args.provider?.trim() || undefined,
      reason: args.reason.trim(),
      requestedBy: actor.userId,
      status: "solicitado",
    });
    await logEvent(
      ctx,
      actor,
      c._id,
      `Solicitó servicio externo: ${args.service.trim()}${args.provider?.trim() ? ` con ${args.provider.trim()}` : ""}`,
    );
    return id;
  },
});

export const update = mutation({
  args: {
    externalId: v.id("externals"),
    status: externalStatus,
    provider: v.optional(v.string()),
    result: v.optional(v.string()),
    comments: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const x = await ctx.db.get(args.externalId);
    if (!x) throw new ConvexError("No existe ese servicio externo.");
    const { actor } = await requireCaseWork(ctx, x.caseId, "gestionarEstudios");
    if (args.status === "con_resultado" && !args.result?.trim()) {
      throw new ConvexError("Escribe el resultado.");
    }
    await ctx.db.patch(x._id, {
      status: args.status,
      provider: args.provider?.trim() || undefined,
      result: args.result?.trim() || undefined,
      comments: args.comments?.trim() || undefined,
      ...(args.status === "con_resultado" && x.status !== "con_resultado" ? { resultAt: Date.now() } : {}),
    });
    if (x.status !== args.status) {
      await logEvent(ctx, actor, x.caseId, `${x.service}: ${args.status.replace("_", " ")}`);
    }
  },
});
