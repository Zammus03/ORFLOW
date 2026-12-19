import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { caseCode, clinicYear, logEvent, managerIds, notify, petLabel, requireCaseWork } from "./lib/access";

const status = v.union(
  v.literal("propuesta"),
  v.literal("programada"),
  v.literal("en_curso"),
  v.literal("realizada"),
  v.literal("cancelada"),
);

/**
 * El médico marca que el paciente va a cirugía. Se crea también el servicio
 * que pide la autorización del propietario: proponer cirugía no es autorizarla.
 */
export const propose = mutation({
  args: {
    caseId: v.id("cases"),
    procedure: v.string(),
    scheduledFor: v.optional(v.string()),
    notes: v.optional(v.string()),
    surgeonId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "registrarClinica");
    if (c.status !== "abierto") throw new ConvexError("El caso no está abierto.");
    if (!args.procedure.trim()) throw new ConvexError("Escribe qué cirugía.");
    const serviceId = await ctx.db.insert("services", {
      caseId: c._id,
      name: `Cirugía: ${args.procedure.trim()}`,
      reason: args.notes?.trim() || undefined,
      requestedBy: actor.userId,
      authorization: "pendiente",
      performed: false,
    });
    const id = await ctx.db.insert("surgeries", {
      caseId: c._id,
      procedure: args.procedure.trim(),
      scheduledFor: args.scheduledFor?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
      status: "propuesta",
      surgeonId: args.surgeonId ?? (actor.role === "medico" ? actor.userId : undefined),
      requestedBy: actor.userId,
      serviceId,
    });
    await logEvent(ctx, actor, c._id, `Propuso cirugía: ${args.procedure.trim()}`, serviceId, "cirugia");
    const pet = await ctx.db.get(c.petId);
    await notify(
      ctx,
      actor,
      await managerIds(ctx),
      `Cirugía por autorizar: ${args.procedure.trim()} para ${petLabel(pet?.name, c.code ?? caseCode(clinicYear(c._creationTime), c.folio))}`,
      c._id,
    );
    return id;
  },
});

export const update = mutation({
  args: {
    surgeryId: v.id("surgeries"),
    status,
    scheduledFor: v.optional(v.string()),
    notes: v.optional(v.string()),
    result: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const s = await ctx.db.get(args.surgeryId);
    if (!s) throw new ConvexError("La cirugía no existe.");
    const { actor } = await requireCaseWork(ctx, s.caseId, "registrarClinica");
    if (args.status === "en_curso" || args.status === "realizada") {
      const service = s.serviceId ? await ctx.db.get(s.serviceId) : null;
      if (service && service.authorization !== "autorizado") {
        throw new ConvexError("La cirugía todavía no está autorizada por el propietario.");
      }
    }
    await ctx.db.patch(s._id, {
      status: args.status,
      scheduledFor: args.scheduledFor?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
      result: args.result?.trim() || undefined,
    });
    // Realizada la cirugía, el servicio queda marcado como realizado.
    if (args.status === "realizada" && s.serviceId) {
      await ctx.db.patch(s.serviceId, { performed: true, performedBy: actor.userId, performedAt: Date.now() });
    }
    if (s.status !== args.status) {
      await logEvent(ctx, actor, s.caseId, `Cirugía ${s.procedure}: ${args.status.replace("_", " ")}`, s.serviceId, "cirugia");
    }
  },
});
