import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";

export type Role = NonNullable<Doc<"profiles">["role"]>;

/**
 * Qué puede hacer cada rol. Esta tabla es la única fuente de verdad: todas
 * las funciones del servidor la consultan, así que ocultar un botón en la
 * pantalla nunca es lo único que protege una acción.
 */
export const PERMISSIONS = {
  // Ver todos los casos, no solo los asignados.
  verTodosLosCasos: ["admin", "gerente", "asistente"],
  registrarPacientes: ["admin", "gerente", "asistente"],
  asignarMedico: ["admin", "gerente"],
  agregarServicio: ["admin", "gerente", "medico"],
  registrarAutorizacion: ["admin", "gerente"],
  marcarRealizado: ["admin", "medico"],
  comentar: ["admin", "gerente", "medico", "asistente"],
  // Anamnesis, examen físico, recetas y reportes.
  registrarClinica: ["admin", "medico"],
  // Iniciar tratamiento, hospitalizar, marcar listo, prioridad.
  cambiarEstadoClinico: ["admin", "gerente", "medico"],
  // Solicitar estudios e interconsultas, registrar resultados y adjuntar archivos.
  gestionarEstudios: ["admin", "gerente", "medico", "asistente"],
  // Notas de hospitalización (evolución, incidentes, reportes de turno).
  registrarHospital: ["admin", "gerente", "medico", "asistente"],
  // Información de San Diego.
  editarIngreso: ["admin", "gerente", "asistente"],
  revisarReporte: ["admin", "gerente"],
  cambiarEstadoCaso: ["admin", "gerente"],
  administrarUsuarios: ["admin"],
  // Estadísticas y auditoría.
  verAdministracion: ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export type Actor = { userId: Id<"users">; profile: Doc<"profiles">; role: Role };

/** El usuario que llama, con un rol activo; si no, lanza un error. */
export async function requireActor(ctx: QueryCtx | MutationCtx): Promise<Actor> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Inicia sesión para continuar.");
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (!profile || !profile.active || !profile.role) {
    throw new ConvexError("Tu cuenta aún no tiene un rol asignado.");
  }
  return { userId, profile, role: profile.role };
}

export async function requirePermission(
  ctx: QueryCtx | MutationCtx,
  permission: Permission,
): Promise<Actor> {
  const actor = await requireActor(ctx);
  if (!can(actor.role, permission)) {
    throw new ConvexError("No tienes permiso para esta acción.");
  }
  return actor;
}

/** Un médico solo puede tocar los casos que tiene asignados. */
export async function requireCaseAccess(
  ctx: QueryCtx | MutationCtx,
  actor: Actor,
  caseId: Id<"cases">,
): Promise<Doc<"cases">> {
  const doc = await ctx.db.get(caseId);
  if (!doc) throw new ConvexError("El caso no existe.");
  if (!can(actor.role, "verTodosLosCasos") && doc.medicoId !== actor.userId) {
    throw new ConvexError("Este caso no está asignado a ti.");
  }
  return doc;
}

export async function logEvent(
  ctx: MutationCtx,
  actor: Actor,
  caseId: Id<"cases">,
  action: string,
  serviceId?: Id<"services">,
  kind?: Doc<"events">["kind"],
) {
  await ctx.db.insert("events", { caseId, serviceId, userId: actor.userId, action, kind });
}

/** Avisos dentro de la app. Nunca se avisa a quien hizo la acción. */
export async function notify(
  ctx: MutationCtx,
  actor: Actor | null,
  userIds: (Id<"users"> | undefined)[],
  text: string,
  caseId?: Id<"cases">,
) {
  const unique = [...new Set(userIds.filter((u): u is Id<"users"> => !!u && u !== actor?.userId))];
  for (const userId of unique) {
    await ctx.db.insert("notifications", { userId, caseId, text, read: false });
  }
}

/** Gerentes y administradores activos, para avisarles. */
export async function managerIds(ctx: QueryCtx | MutationCtx): Promise<Id<"users">[]> {
  const ids: Id<"users">[] = [];
  for (const role of ["gerente", "admin"] as const) {
    const ps = await ctx.db
      .query("profiles")
      .withIndex("by_role", (q) => q.eq("role", role))
      .collect();
    ids.push(...ps.filter((p) => p.active).map((p) => p.userId));
  }
  return ids;
}

export function petLabel(petName: string | undefined, code: string) {
  return `${petName ?? "Paciente"} (${code})`;
}

/**
 * Para trabajar un caso: el permiso y, si es médico, que sea su caso.
 * Gerencia y asistentes pueden trabajar cualquier caso según su permiso.
 */
export async function requireCaseWork(
  ctx: MutationCtx,
  caseId: Id<"cases">,
  permission: Permission,
): Promise<{ actor: Actor; c: Doc<"cases"> }> {
  const actor = await requirePermission(ctx, permission);
  const c = await requireCaseAccess(ctx, actor, caseId);
  if (actor.role === "medico" && c.medicoId !== actor.userId) {
    throw new ConvexError("Este caso no está asignado a ti.");
  }
  return { actor, c };
}

/** Año en la hora de Tijuana, para el código del caso. */
export function clinicYear(now = Date.now()): number {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Tijuana", year: "numeric" }).format(now),
  );
}

export function caseCode(year: number, folio: number) {
  return `OV_${year}_${String(folio).padStart(4, "0")}`;
}

export async function logAdmin(
  ctx: MutationCtx,
  userId: Id<"users">,
  action: string,
  targetUserId?: Id<"users">,
) {
  await ctx.db.insert("adminEvents", { userId, action, targetUserId });
}

export async function adminIds(ctx: QueryCtx | MutationCtx): Promise<Id<"users">[]> {
  const ps = await ctx.db.query("profiles").withIndex("by_role", (q) => q.eq("role", "admin")).collect();
  return ps.filter((p) => p.active).map((p) => p.userId);
}
