import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { logEvent, requireCaseWork } from "./lib/access";

const item = v.object({
  medication: v.string(),
  dose: v.string(),
  frequency: v.string(),
  duration: v.string(),
  route: v.optional(v.string()),
});

export const create = mutation({
  args: { caseId: v.id("cases"), items: v.array(item), indications: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "registrarClinica");
    const items = args.items
      .map((i) => ({
        medication: i.medication.trim(),
        dose: i.dose.trim(),
        frequency: i.frequency.trim(),
        duration: i.duration.trim(),
        route: i.route?.trim() || undefined,
      }))
      .filter((i) => i.medication);
    if (!items.length) throw new ConvexError("Agrega al menos un medicamento.");
    if (items.some((i) => !i.dose || !i.frequency || !i.duration)) {
      throw new ConvexError("Cada medicamento necesita dosis, frecuencia y duración.");
    }
    const id = await ctx.db.insert("prescriptions", {
      caseId: c._id,
      authorId: actor.userId,
      items,
      indications: args.indications?.trim() || undefined,
    });
    await logEvent(ctx, actor, c._id, `Hizo una receta: ${items.map((i) => i.medication).join(", ")}`, undefined, "tratamiento");
    return id;
  },
});
