import { ConvexError, v } from "convex/values";
import { mutation, query, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import {
  can,
  caseCode,
  clinicYear,
  logEvent,
  managerIds,
  notify,
  petLabel,
  requireCaseWork,
  requireActor,
  requireCaseAccess,
  requirePermission,
} from "./lib/access";
import { clinicalStatus, priority, sex, shift, studyType } from "./schema";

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

export function displayCode(c: Doc<"cases">) {
  return c.code ?? caseCode(clinicYear(c._creationTime), c.folio);
}

async function summarize(ctx: QueryCtx, c: Doc<"cases">) {
  const [pet, owner, services, studies, reports] = await Promise.all([
    ctx.db.get(c.petId),
    ctx.db.get(c.ownerId),
    ctx.db.query("services").withIndex("by_case", (q) => q.eq("caseId", c._id)).collect(),
    ctx.db.query("studies").withIndex("by_case", (q) => q.eq("caseId", c._id)).collect(),
    ctx.db.query("reports").withIndex("by_case", (q) => q.eq("caseId", c._id)).collect(),
  ]);
  return {
    ...c,
    code: displayCode(c),
    clinicalStatus: c.clinicalStatus ?? "pendiente",
    priority: c.priority ?? "normal",
    sex: pet?.sex ?? "desconocido",
    ageYears: pet?.ageYears,
    ageMonths: pet?.ageMonths,
    ageApprox: pet?.ageApprox ?? false,
    weightShown: c.exam?.peso ?? c.weight ?? pet?.weight ?? null,
    studiesPending: studies.filter((s) => s.status === "solicitado" || s.status === "en_proceso").length,
    reportsInReview: reports.filter((r) => r.status === "en_revision").length,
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
    const [pet, owner, services, comments, events, media, studies, externals, prescriptions, reports] = await Promise.all([
      ctx.db.get(c.petId),
      ctx.db.get(c.ownerId),
      ctx.db.query("services").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("comments").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("events").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("media").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("studies").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("externals").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("prescriptions").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
      ctx.db.query("reports").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect(),
    ]);
    const surgeries = await ctx.db.query("surgeries").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect();
    const hospitalNotes = await ctx.db.query("hospitalNotes").withIndex("by_case", (q) => q.eq("caseId", caseId)).collect();
    const withName = async <T extends Record<string, any>>(doc: T, key: keyof T & string) => ({
      ...doc,
      [`${key}Name`]: await nameOf(ctx, doc[key]),
    });
    return {
      case: {
        ...c,
        code: displayCode(c),
        clinicalStatus: c.clinicalStatus ?? "pendiente",
        priority: c.priority ?? "normal",
        medicoName: await nameOf(ctx, c.medicoId),
        reportReviewedByName: await nameOf(ctx, c.reportReviewedBy),
      },
      studies: await Promise.all(studies.map((x) => withName(x, "requestedBy"))),
      externals: await Promise.all(externals.map((x) => withName(x, "requestedBy"))),
      prescriptions: await Promise.all(prescriptions.map((x) => withName(x, "authorId"))),
      hospitalNotes: await Promise.all(hospitalNotes.map((x) => withName(x, "authorId"))),
      surgeries: await Promise.all(surgeries.map((x) => withName(x, "surgeonId"))),
      reports: await Promise.all(
        reports.map(async (r) => ({
          ...r,
          authorName: await nameOf(ctx, r.authorId),
          reviewedByName: await nameOf(ctx, r.reviewedBy),
        })),
      ),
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
  sex: v.optional(sex),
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
    priority: v.optional(priority),
    weight: v.optional(v.string()),
    sdComments: v.optional(v.string()),
    sdInfo: v.optional(v.string()),
    services: v.array(v.object({ name: v.string(), requiresAuth: v.boolean() })),
    // Estudios que el manager ya sabe que se necesitan al registrar.
    studies: v.optional(v.array(v.object({ type: studyType, reason: v.string() }))),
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

    // El consecutivo vuelve a 1 cada año: OV_2026_0001, OV_2027_0001...
    const year = clinicYear();
    const counter = await ctx.db
      .query("counters")
      .withIndex("by_name", (q) => q.eq("name", "folio"))
      .unique();
    const sameYear = counter && (counter.year ?? year) === year;
    const folio = (sameYear ? counter.value : 0) + 1;
    if (counter) await ctx.db.patch(counter._id, { value: folio, year });
    else await ctx.db.insert("counters", { name: "folio", value: folio, year });
    const code = caseCode(year, folio);

    const caseId = await ctx.db.insert("cases", {
      folio,
      petId,
      ownerId,
      medicoId: args.medicoId,
      shift: args.shift,
      code,
      priority: args.priority ?? "normal",
      clinicalStatus: "pendiente",
      weight: args.weight?.trim() || undefined,
      sdComments: args.sdComments?.trim() || undefined,
      sdInfo: args.sdInfo?.trim() || undefined,
      reason: args.reason.trim(),
      anamnesis: args.anamnesis?.trim() || undefined,
      status: "abierto",
      createdBy: actor.userId,
    });
    await logEvent(ctx, actor, caseId, `Llegó el paciente. Caso ${code} (turno de ${SHIFT_LABEL[args.shift]})`, undefined, "llegada");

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
    for (const st of args.studies ?? []) {
      await ctx.db.insert("studies", {
        caseId,
        type: st.type,
        reason: st.reason.trim() || "Indicado al ingreso",
        requestedBy: actor.userId,
        status: "solicitado",
        atIntake: true,
      });
      await logEvent(ctx, actor, caseId, `Pidió estudio al ingreso: ${st.type.replace("_", " ")}`, undefined, "estudio");
    }
    if (args.priority === "urgente") {
      const pet = await ctx.db.get(petId);
      await notify(ctx, actor, await managerIds(ctx), `Emergencia: ${petLabel(pet?.name, code)}`, caseId);
    }
    if (args.weight?.trim()) await ctx.db.patch(petId, { weight: args.weight.trim() });
    if (args.medicoId) {
      await logEvent(ctx, actor, caseId, "Asignó médico", undefined, "asignado");
      const pet = await ctx.db.get(petId);
      await notify(ctx, actor, [args.medicoId], `Te asignaron a ${petLabel(pet?.name, code)}`, caseId);
    }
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
    await logEvent(ctx, actor, caseId, label, undefined, medicoId ? "asignado" : undefined);
    if (medicoId && medicoId !== c.medicoId) {
      const pet = await ctx.db.get(c.petId);
      await notify(ctx, actor, [medicoId], `Te asignaron a ${petLabel(pet?.name, displayCode(c))}`, caseId);
    }
  },
});

/** Iniciar tratamiento, hospitalizar, marcar listo. */
export const setClinicalStatus = mutation({
  args: { caseId: v.id("cases"), clinicalStatus, onlyConsult: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "cambiarEstadoClinico");
    if (c.status !== "abierto") throw new ConvexError("El caso no está abierto.");
    if ((c.clinicalStatus ?? "pendiente") === args.clinicalStatus) return;
    if (args.onlyConsult && args.clinicalStatus !== "listo") {
      throw new ConvexError("Solo consulta se marca al dejar listo al paciente.");
    }
    await ctx.db.patch(c._id, {
      clinicalStatus: args.clinicalStatus,
      statusChangedAt: Date.now(),
      ...(args.clinicalStatus === "listo" ? { onlyConsult: !!args.onlyConsult } : {}),
    });
    if (args.onlyConsult) {
      await logEvent(ctx, actor, c._id, "Fue solo consulta (sin estudios ni tratamientos)", undefined, "consulta");
    }
    const [label, kind] = {
      pendiente: ["Regresó el caso a pendiente", undefined],
      en_tratamiento: ["Inició tratamiento", "tratamiento"],
      hospitalizado: ["Hospitalizó al paciente", "hospitalizacion"],
      listo: ["Marcó al paciente como listo", "listo"],
      entregado: ["Registró el regreso del paciente", "regreso"],
    }[args.clinicalStatus] as [string, Doc<"events">["kind"]];
    await logEvent(ctx, actor, c._id, label, undefined, kind);
    if (args.clinicalStatus === "listo" || args.clinicalStatus === "hospitalizado") {
      const pet = await ctx.db.get(c.petId);
      await notify(
        ctx,
        actor,
        await managerIds(ctx),
        `${petLabel(pet?.name, displayCode(c))}: ${label.toLowerCase()}`,
        c._id,
      );
    }
  },
});

export const setPriority = mutation({
  args: { caseId: v.id("cases"), priority },
  handler: async (ctx, args) => {
    const { actor, c } = await requireCaseWork(ctx, args.caseId, "cambiarEstadoClinico");
    await ctx.db.patch(c._id, { priority: args.priority });
    if (args.priority === "urgente" && c.priority !== "urgente") {
      const pet = await ctx.db.get(c.petId);
      await notify(ctx, actor, await managerIds(ctx), `Emergencia: ${petLabel(pet?.name, displayCode(c))}`, c._id);
    }
    await logEvent(ctx, actor, c._id, `Cambió la prioridad a ${args.priority}`);
  },
});

/** Datos de ingreso y lo que mandó San Diego. */
export const updateIntake = mutation({
  args: {
    caseId: v.id("cases"),
    reason: v.string(),
    anamnesis: v.optional(v.string()),
    sdComments: v.optional(v.string()),
    sdInfo: v.optional(v.string()),
    weight: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "editarIngreso");
    const c = await ctx.db.get(args.caseId);
    if (!c) throw new ConvexError("El caso no existe.");
    if (!args.reason.trim()) throw new ConvexError("El motivo no puede quedar vacío.");
    await ctx.db.patch(c._id, {
      reason: args.reason.trim(),
      anamnesis: args.anamnesis?.trim() || undefined,
      sdComments: args.sdComments?.trim() || undefined,
      sdInfo: args.sdInfo?.trim() || undefined,
      weight: args.weight?.trim() || undefined,
    });
    if (args.weight?.trim()) await ctx.db.patch(c.petId, { weight: args.weight.trim() });
    await logEvent(ctx, actor, c._id, "Actualizó la información de ingreso");
  },
});

/** Corregir datos del propietario y de la mascota. */
export const updatePatient = mutation({
  args: {
    caseId: v.id("cases"),
    owner: v.object({ name: v.string(), phone: v.optional(v.string()), email: v.optional(v.string()) }),
    pet: newPet,
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "editarIngreso");
    const c = await ctx.db.get(args.caseId);
    if (!c) throw new ConvexError("El caso no existe.");
    if (!args.owner.name.trim() || !args.pet.name.trim()) {
      throw new ConvexError("Faltan nombres del propietario o la mascota.");
    }
    await ctx.db.patch(c.ownerId, {
      name: args.owner.name.trim(),
      phone: args.owner.phone?.trim() || undefined,
      email: args.owner.email?.trim() || undefined,
    });
    await ctx.db.patch(c.petId, {
      ...args.pet,
      name: args.pet.name.trim(),
      microchipNumber: args.pet.microchip === "si" ? args.pet.microchipNumber?.trim() || undefined : undefined,
    });
    await logEvent(ctx, actor, c._id, "Corrigió datos del propietario o la mascota");
  },
});

/**
 * Bandeja del manager: todo lo que espera algo, sin buscar en WhatsApp.
 * El médico recibe la misma vista limitada a sus casos.
 */
export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireActor(ctx);
    const all = can(actor.role, "verTodosLosCasos");
    const open = all
      ? await ctx.db.query("cases").withIndex("by_status", (q) => q.eq("status", "abierto")).take(500)
      : await ctx.db
          .query("cases")
          .withIndex("by_medico_status", (q) => q.eq("medicoId", actor.userId).eq("status", "abierto"))
          .take(500);
    const cases = await Promise.all(open.map((c) => summarize(ctx, c)));
    const brief = (c: (typeof cases)[number]) => ({
      _id: c._id, code: c.code, petName: c.petName, ownerName: c.ownerName,
      medicoName: c.medicoName, priority: c.priority, clinicalStatus: c.clinicalStatus,
    });
    const reportsInReview = all
      ? await ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "en_revision")).take(100)
      : [];
    const byId = new Map(cases.map((c) => [c._id, c]));
    const approved = all
      ? (await ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "aprobado")).take(200)).filter((r) => !r.sentAt)
      : [];
    return {
      reports: (
        await Promise.all(
          reportsInReview.map(async (r) => {
            const c = byId.get(r.caseId);
            return c ? { ...r, authorName: await nameOf(ctx, r.authorId), case: brief(c) } : null;
          }),
        )
      ).filter((x) => x !== null),
      porEnviar: (
        await Promise.all(
          approved.map(async (r) => {
            const c = byId.get(r.caseId);
            return c ? { ...r, authorName: await nameOf(ctx, r.authorId), case: brief(c) } : null;
          }),
        )
      ).filter((x) => x !== null),
      sinMedico: cases.filter((c) => !c.medicoId).map(brief),
      autorizaciones: cases.filter((c) => c.servicesPendingAuth > 0).map((c) => ({ ...brief(c), count: c.servicesPendingAuth })),
      estudios: cases.filter((c) => c.studiesPending > 0).map((c) => ({ ...brief(c), count: c.studiesPending })),
      pendientes: cases.filter((c) => c.clinicalStatus === "pendiente").map(brief),
      enTratamiento: cases.filter((c) => c.clinicalStatus === "en_tratamiento").map(brief),
      hospitalizados: cases.filter((c) => c.clinicalStatus === "hospitalizado").map(brief),
      listos: cases.filter((c) => c.clinicalStatus === "listo").map(brief),
      emergencias: cases.filter((c) => c.priority === "urgente").map(brief),
      hoy: cases.filter((c) => sameClinicDay(c._creationTime, Date.now())).length,
    };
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
    const c = await ctx.db.get(caseId);
    if (c) {
      const pet = await ctx.db.get(c.petId);
      await notify(ctx, actor, [c.medicoId], `Nuevo comentario de ${actor.profile.name} en ${petLabel(pet?.name, displayCode(c))}`, caseId);
    }
  },
});

function clinicDay(ms: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Tijuana" }).format(ms);
}
function sameClinicDay(a: number, b: number) {
  return clinicDay(a) === clinicDay(b);
}

/**
 * ¿Qué está haciendo cada médico? Paciente actual (el último que empezó a
 * tratar), desde cuándo, y el siguiente pendiente por prioridad.
 */
export const doctorsBoard = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "asignarMedico");
    const medicos = (
      await ctx.db.query("profiles").withIndex("by_role", (q) => q.eq("role", "medico")).collect()
    ).filter((p) => p.active);
    const rank = { urgente: 0, alta: 1, normal: 2, baja: 3 } as const;
    return await Promise.all(
      medicos.map(async (m) => {
        const open = await ctx.db
          .query("cases")
          .withIndex("by_medico_status", (q) => q.eq("medicoId", m.userId).eq("status", "abierto"))
          .collect();
        const petName = async (c: Doc<"cases"> | undefined) =>
          c ? { _id: c._id, code: displayCode(c), petName: (await ctx.db.get(c.petId))?.name ?? "" } : null;
        const treating = open
          .filter((c) => c.clinicalStatus === "en_tratamiento")
          .sort((a, b) => (b.statusChangedAt ?? b._creationTime) - (a.statusChangedAt ?? a._creationTime));
        const next = open
          .filter((c) => (c.clinicalStatus ?? "pendiente") === "pendiente")
          .sort((a, b) => rank[a.priority ?? "normal"] - rank[b.priority ?? "normal"] || a._creationTime - b._creationTime);
        const current = treating[0];
        return {
          userId: m.userId,
          name: m.name,
          shift: m.shift ?? null,
          current: await petName(current),
          since: current ? (current.statusChangedAt ?? current._creationTime) : null,
          next: await petName(next[0]),
          counts: {
            total: open.length,
            pendientes: next.length,
            tratamiento: treating.length,
            hospitalizados: open.filter((c) => c.clinicalStatus === "hospitalizado").length,
          },
        };
      }),
    );
  },
});
