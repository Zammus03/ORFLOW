import { ConvexError, v } from "convex/values";
import { mutation, query, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import {
  can,
  logEvent,
  requireActor,
  requireCaseAccess,
  requirePermission,
} from "./lib/access";
import { shift } from "./schema";

const SHIFT_LABEL = { dia: "día", noche: "noche" } as const;

const caseStatus = v.union(v.literal("abierto"), v.literal("cerrado"), v.literal("archivado"));

async function nameOf(ctx: QueryCtx, userId: Id<"users"> | undefined) {
  if (!userId) return null;
  const p = await ctx.db
    .query("profiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  return p?.name ?? "Usuario";
}

async function summarize(ctx: QueryCtx, c: Doc<"cases">) {
  const [pet, owner, services] = await Promise.all([
    ctx.db.get(c.petId),
    ctx.db.get(c.ownerId),
    ctx.db.query("services").withIndex("by_case", (q) => q.eq("caseId", c._id)).collect(),
  ]);
  return {
    ...c,
    petName: pet?.name ?? "",
    species: pet?.species ?? "",
    ownerName: owner?.name ?? "",
    medicoName: await nameOf(ctx, c.medicoId),
    servicesTotal: services.length,
    servicesPendingAuth: services.filter((s) => s.authorization === "pendiente").length,
    servicesDone: services.filter((s) => s.performed).length,
  };
}

/**
 * Lista de casos. Gerencia y asistentes ven todos; un médico solo ve los que
 * tiene asignados, aunque pida otros.
 */
export const list = query({
  args: { status: caseStatus, shift: v.optional(shift) },
  handler: async (ctx, { status, shift }) => {
    const actor = await requireActor(ctx);
    const docs = can(actor.role, "verTodosLosCasos")
      ? await ctx.db
          .query("cases")
          .withIndex("by_status", (q) => q.eq("status", status))
          .order("desc")
          .take(200)
      : await ctx.db
          .query("cases")
          .withIndex("by_medico_status", (q) =>
            q.eq("medicoId", actor.userId).eq("status", status),
          )
          .order("desc")
          .take(200);
    const filtered = shift ? docs.filter((c) => c.shift === shift) : docs;
    return await Promise.all(filtered.map((c) => summarize(ctx, c)));
  },
});

export const get = query({
  args: { caseId: v.id("cases") },
  handler: async (ctx, { caseId }) => {
    const actor = await requireActor(ctx);
    const c = await requireCaseAccess(ctx, actor, caseId);
    const [pet, owner, services, comments, events, media] = await Promise.all([
      ctx.db.get(c.petId),
      ctx.db.get(c.ownerId),
      ctx.db.query("services").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("comments").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("events").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("media").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
    ]);
    return {
      case: {
        ...c,
        medicoName: await nameOf(ctx, c.medicoId),
        reportReviewedByName: await nameOf(ctx, c.reportReviewedBy),
      },
      media: await Promise.all(
        media.map(async (m) => ({
          ...m,
          url: await ctx.storage.getUrl(m.storageId),
          uploadedByName: await nameOf(ctx, m.uploadedBy),
        })),
      ),
      pet,
      owner,
      services: await Promise.all(
        services.map(async (s) => ({
          ...s,
          requestedByName: await nameOf(ctx, s.requestedBy),
          authorizationByName: await nameOf(ctx, s.authorizationBy),
          performedByName: await nameOf(ctx, s.performedBy),
        })),
      ),
      comments: await Promise.all(
        comments.map(async (m) => ({ ...m, userName: await nameOf(ctx, m.userId) })),
      ),
      events: await Promise.all(
        events.map(async (e) => ({ ...e, userName: await nameOf(ctx, e.userId) })),
      ),
    };
  },
});

export const searchOwners = query({
  args: { text: v.string() },
  handler: async (ctx, { text }) => {
    await requirePermission(ctx, "registrarPacientes");
    if (!text.trim()) return [];
    const owners = await ctx.db
      .query("owners")
      .withSearchIndex("search_name", (q) => q.search("name", text))
      .take(10);
    return await Promise.all(
      owners.map(async (o) => ({
        ...o,
        pets: await ctx.db
          .query("pets")
          .withIndex("by_owner", (q) => q.eq("ownerId", o._id))
          .collect(),
      })),
    );
  },
});

const newOwner = v.object({
  name: v.string(),
  phone: v.optional(v.string()),
  email: v.optional(v.string()),
});

const newPet = v.object({
  name: v.string(),
  species: v.string(),
  breed: v.optional(v.string()),
  ageYears: v.optional(v.number()),
  ageMonths: v.optional(v.number()),
  ageApprox: v.boolean(),
  microchip: v.union(v.literal("si"), v.literal("no"), v.literal("desconocido")),
  microchipNumber: v.optional(v.string()),
});

/**
 * Registra un caso. Se puede reutilizar un propietario y una mascota que ya
 * existen (para no duplicar expedientes) o crearlos en el mismo paso.
 */
export const create = mutation({
  args: {
    ownerId: v.optional(v.id("owners")),
    owner: v.optional(newOwner),
    petId: v.optional(v.id("pets")),
    pet: v.optional(newPet),
    reason: v.string(),
    anamnesis: v.optional(v.string()),
    medicoId: v.optional(v.id("users")),
    shift,
    services: v.array(v.object({ name: v.string(), requiresAuth: v.boolean() })),
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "registrarPacientes");
    if (!args.reason.trim()) throw new ConvexError("Escribe el motivo de la consulta.");
    if (args.medicoId && !can(actor.role, "asignarMedico")) {
      throw new ConvexError("No tienes permiso para asignar médico.");
    }

    let ownerId = args.ownerId;
    if (!ownerId) {
      if (!args.owner?.name.trim()) throw new ConvexError("Falta el nombre del propietario.");
      ownerId = await ctx.db.insert("owners", { ...args.owner, name: args.owner.name.trim() });
    } else if (!(await ctx.db.get(ownerId))) {
      throw new ConvexError("El propietario no existe.");
    }

    let petId = args.petId;
    if (petId) {
      const pet = await ctx.db.get(petId);
      if (!pet || pet.ownerId !== ownerId) {
        throw new ConvexError("La mascota no pertenece a ese propietario.");
      }
    } else {
      if (!args.pet?.name.trim()) throw new ConvexError("Falta el nombre de la mascota.");
      if (args.pet.microchip !== "si" && args.pet.microchipNumber) {
        throw new ConvexError("Solo se guarda número de microchip si tiene microchip.");
      }
      petId = await ctx.db.insert("pets", { ...args.pet, name: args.pet.name.trim(), ownerId });
    }

    if (args.medicoId) await assertMedico(ctx, args.medicoId);

    const counter = await ctx.db
      .query("counters")
      .withIndex("by_name", (q) => q.eq("name", "folio"))
      .unique();
    const folio = (counter?.value ?? 0) + 1;
    if (counter) await ctx.db.patch(counter._id, { value: folio });
    else await ctx.db.insert("counters", { name: "folio", value: folio });

    const caseId = await ctx.db.insert("cases", {
      folio,
      petId,
      ownerId,
      medicoId: args.medicoId,
      shift: args.shift,
      reason: args.reason.trim(),
      anamnesis: args.anamnesis?.trim() || undefined,
      status: "abierto",
      createdBy: actor.userId,
    });
    await logEvent(ctx, actor, caseId, `Creó el caso #${folio} (turno de ${SHIFT_LABEL[args.shift]})`);

    for (const s of args.services) {
      if (!s.name.trim()) continue;
      const serviceId = await ctx.db.insert("services", {
        caseId,
        name: s.name.trim(),
        requestedBy: actor.userId,
        authorization: s.requiresAuth ? "pendiente" : "no_requiere",
        performed: false,
      });
      await logEvent(ctx, actor, caseId, `Solicitó el servicio "${s.name.trim()}"`, serviceId);
    }
    if (args.medicoId) await logEvent(ctx, actor, caseId, "Asignó médico");
    return caseId;
  },
});

async function assertMedico(ctx: QueryCtx, userId: Id<"users">) {
  const p = await ctx.db
    .query("profiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (!p || !p.active || p.role !== "medico") {
    throw new ConvexError("Esa persona no es un médico activo.");
  }
  return p;
}

export const assign = mutation({
  args: { caseId: v.id("cases"), medicoId: v.optional(v.id("users")) },
  handler: async (ctx, { caseId, medicoId }) => {
    const actor = await requirePermission(ctx, "asignarMedico");
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("El caso no existe.");
    let label = "Quitó la asignación de médico";
    if (medicoId) label = `Asignó el caso a ${(await assertMedico(ctx, medicoId)).name}`;
    await ctx.db.patch(caseId, { medicoId });
    await logEvent(ctx, actor, caseId, label);
  },
});

/** Pasar un caso al otro turno (por ejemplo, en el cambio de guardia). */
export const setShift = mutation({
  args: { caseId: v.id("cases"), shift },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "asignarMedico");
    const c = await ctx.db.get(args.caseId);
    if (!c) throw new ConvexError("El caso no existe.");
    if (c.shift === args.shift) return;
    await ctx.db.patch(args.caseId, { shift: args.shift });
    await logEvent(ctx, actor, args.caseId, `Pasó el caso al turno de ${SHIFT_LABEL[args.shift]}`);
  },
});

/** Cerrar o archivar en lugar de borrar: los datos clínicos se conservan. */
export const setStatus = mutation({
  args: { caseId: v.id("cases"), status: caseStatus },
  handler: async (ctx, { caseId, status }) => {
    const actor = await requirePermission(ctx, "cambiarEstadoCaso");
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("El caso no existe.");
    await ctx.db.patch(caseId, { status });
    await logEvent(ctx, actor, caseId, `Cambió el estado del caso a "${status}"`);
  },
});

export const addComment = mutation({
  args: { caseId: v.id("cases"), text: v.string() },
  handler: async (ctx, { caseId, text }) => {
    const actor = await requirePermission(ctx, "comentar");
    await requireCaseAccess(ctx, actor, caseId);
    if (!text.trim()) throw new ConvexError("El comentario está vacío.");
    await ctx.db.insert("comments", { caseId, userId: actor.userId, text: text.trim() });
  },
});
