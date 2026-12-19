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
  // Anamnesis, examen físico, videos y enviar el reporte a revisión.
  registrarClinica: ["admin", "medico"],
  revisarReporte: ["admin", "gerente"],
  cambiarEstadoCaso: ["admin", "gerente"],
  administrarUsuarios: ["admin"],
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
) {
  await ctx.db.insert("events", { caseId, serviceId, userId: actor.userId, action });
}
