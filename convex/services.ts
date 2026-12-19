import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { can, caseCode, clinicYear, logEvent, managerIds, notify, petLabel, requireCaseAccess, requirePermission } from "./lib/access";
import { Doc } from "./_generated/dataModel";
import { MutationCtx } from "./_generated/server";
import { authorization } from "./schema";

const LABELS = {
  no_requiere: "no requiere autorización",
  pendiente: "pendiente de autorización",
  en_conversacion: "en conversación con el propietario",
  autorizado: "autorizado",
  rechazado: "rechazado",
} as const;

/**
 * Agregar un servicio al caso. Si lo pide un médico, siempre queda
 * "pendiente": solicitar no es autorizar, y la respuesta del propietario la
 * registra gerencia.
 */
export const add = mutation({
  args: { caseId: v.id("cases"), name: v.string(), requiresAuth: v.boolean(), reason: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "agregarServicio");
    const c = await requireCaseAccess(ctx, actor, args.caseId);
    if (c.status !== "abierto") throw new ConvexError("El caso no está abierto.");
    if (!args.name.trim()) throw new ConvexError("Escribe el nombre del servicio.");
    const managesAuth = can(actor.role, "registrarAutorizacion");
    const serviceId = await ctx.db.insert("services", {
      caseId: args.caseId,
      name: args.name.trim(),
      reason: args.reason?.trim() || undefined,
      requestedBy: actor.userId,
      authorization: !managesAuth || args.requiresAuth ? "pendiente" : "no_requiere",
      performed: false,
    });
    if (!managesAuth || args.requiresAuth) {
      await notify(ctx, actor, await managerIds(ctx), `Autorización por pedir: ${args.name.trim()} para ${await label(ctx, c)}`, c._id);
    }
    await logEvent(ctx, actor, args.caseId, `Solicitó el servicio "${args.name.trim()}"`, serviceId, args.requiresAuth || !managesAuth ? "autorizacion" : undefined);
    return serviceId;
  },
});

/** Gerencia registra la respuesta del propietario y cómo llegó. */
export const setAuthorization = mutation({
  args: {
    serviceId: v.id("services"),
    authorization,
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "registrarAutorizacion");
    const s = await ctx.db.get(args.serviceId);
    if (!s) throw new ConvexError("El servicio no existe.");
    if (s.performed) {
      throw new ConvexError("El servicio ya se realizó; su autorización no se puede cambiar.");
    }
    if ((args.authorization === "autorizado" || args.authorization === "rechazado") && !args.note?.trim()) {
      throw new ConvexError("Anota cómo respondió el propietario (llamada, WhatsApp, firma...).");
    }
    await ctx.db.patch(s._id, {
      authorization: args.authorization,
      authorizationBy: actor.userId,
      authorizationAt: Date.now(),
      authorizationNote: args.note?.trim() || undefined,
    });
    await logEvent(
      ctx,
      actor,
      s.caseId,
      `Marcó "${s.name}" como ${LABELS[args.authorization]}${args.note?.trim() ? ` (${args.note.trim()})` : ""}`,
      s._id,
      "autorizacion",
    );
    const c = await ctx.db.get(s.caseId);
    if (c) {
      await notify(
        ctx,
        actor,
        [c.medicoId, s.requestedBy],
        `${s.name} de ${await label(ctx, c)}: ${LABELS[args.authorization]}`,
        c._id,
      );
    }
  },
});

/** El médico confirma que lo hizo. Autorizado no significa realizado. */
export const setPerformed = mutation({
  args: { serviceId: v.id("services"), performed: v.boolean() },
  handler: async (ctx, { serviceId, performed }) => {
    const actor = await requirePermission(ctx, "marcarRealizado");
    const s = await ctx.db.get(serviceId);
    if (!s) throw new ConvexError("El servicio no existe.");
    const c = await requireCaseAccess(ctx, actor, s.caseId);
    if (c.status !== "abierto") throw new ConvexError("El caso no está abierto.");
    if (performed && s.authorization !== "no_requiere" && s.authorization !== "autorizado") {
      throw new ConvexError("Este servicio todavía no está autorizado por el propietario.");
    }
    if (performed && actor.role === "medico" && c.medicoId !== actor.userId) {
      throw new ConvexError("Este caso no está asignado a ti.");
    }
    await ctx.db.patch(serviceId, {
      performed,
      performedBy: performed ? actor.userId : undefined,
      performedAt: performed ? Date.now() : undefined,
    });
    await logEvent(
      ctx,
      actor,
      s.caseId,
      performed ? `Marcó "${s.name}" como realizado` : `Desmarcó "${s.name}" como realizado`,
      serviceId,
    );
  },
});

async function label(ctx: MutationCtx, c: Doc<"cases">) {
  const pet = await ctx.db.get(c.petId);
  return petLabel(pet?.name, c.code ?? caseCode(clinicYear(c._creationTime), c.folio));
}

/** Panel de autorizaciones: lo que espera decisión del propietario. */
export const pending = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "registrarAutorizacion");
    const open = await ctx.db
      .query("cases")
      .withIndex("by_status", (q) => q.eq("status", "abierto"))
      .take(500);
    const rows = [];
    for (const c of open) {
      const services = await ctx.db
        .query("services")
        .withIndex("by_case", (q) => q.eq("caseId", c._id))
        .collect();
      const waiting = services.filter(
        (s) => s.authorization === "pendiente" || s.authorization === "en_conversacion",
      );
      if (!waiting.length) continue;
      const pet = await ctx.db.get(c.petId);
      const owner = await ctx.db.get(c.ownerId);
      for (const s of waiting) {
        const p = await ctx.db
          .query("profiles")
          .withIndex("by_user", (q) => q.eq("userId", s.requestedBy))
          .unique();
        rows.push({
          ...s,
          caseCode: c.code ?? caseCode(clinicYear(c._creationTime), c.folio),
          petName: pet?.name ?? "",
          ownerName: owner?.name ?? "",
          ownerPhone: owner?.phone ?? null,
          priority: c.priority ?? "normal",
          requestedByName: p?.name ?? "Usuario",
        });
      }
    }
    return rows.sort((a, b) => a._creationTime - b._creationTime);
  },
});
