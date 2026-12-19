import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { adminIds, logAdmin, notify, PERMISSIONS, requirePermission } from "./lib/access";
import { role, staffShift } from "./schema";

/** Datos del usuario que llama, o null si no ha iniciado sesión. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    return {
      userId,
      email: user?.email ?? null,
      name: profile?.name ?? user?.name ?? "",
      role: profile?.active ? (profile.role ?? null) : null,
      hasProfile: !!profile,
      mustChangePassword: !!profile?.mustChangePassword,
      shift: profile?.shift ?? null,
      permissions: PERMISSIONS,
    };
  },
});

/**
 * Crea el perfil después del primer inicio de sesión. La primera persona que
 * entra a una instalación nueva queda como administradora; las demás esperan
 * a que un administrador les asigne un rol.
 */
export const ensureProfile = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Inicia sesión para continuar.");
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (existing) return existing._id;
    const user = await ctx.db.get(userId);
    const anyProfile = await ctx.db.query("profiles").first();
    return await ctx.db.insert("profiles", {
      userId,
      name: user?.name ?? user?.email ?? "Sin nombre",
      role: anyProfile ? undefined : "admin",
      active: !anyProfile,
    });
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "administrarUsuarios");
    const profiles = await ctx.db.query("profiles").collect();
    return await Promise.all(
      profiles.map(async (p) => ({
        ...p,
        email: (await ctx.db.get(p.userId))?.email ?? null,
      })),
    );
  },
});

export const setRole = mutation({
  args: {
    profileId: v.id("profiles"),
    role: v.optional(role),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "administrarUsuarios");
    if (args.profileId === actor.profile._id && (args.role !== "admin" || !args.active)) {
      throw new ConvexError("No puedes quitarte tu propio acceso de administrador.");
    }
    const before = await ctx.db.get(args.profileId);
    if (!before) throw new ConvexError("No encontré la cuenta.");
    await ctx.db.patch(args.profileId, { role: args.role, active: args.active });
    const changes = [];
    if (before.role !== args.role) changes.push(`rol: ${before.role ?? "sin rol"} → ${args.role ?? "sin rol"}`);
    if (before.active !== args.active) changes.push(args.active ? "reactivó la cuenta" : "desactivó la cuenta");
    if (changes.length) {
      const text = `${before.name}: ${changes.join(", ")}`;
      await logAdmin(ctx, actor.userId, text, before.userId);
      await notify(ctx, actor, await adminIds(ctx), `Cambio de usuario por ${actor.profile.name}. ${text}`);
    }
  },
});

/** Corregir el nombre de alguien del equipo. */
export const updateName = mutation({
  args: { profileId: v.id("profiles"), name: v.string() },
  handler: async (ctx, { profileId, name }) => {
    const actor = await requirePermission(ctx, "administrarUsuarios");
    const p = await ctx.db.get(profileId);
    if (!p) throw new ConvexError("No encontré la cuenta.");
    if (!name.trim()) throw new ConvexError("El nombre no puede quedar vacío.");
    await ctx.db.patch(profileId, { name: name.trim() });
    await ctx.db.patch(p.userId, { name: name.trim() });
    await logAdmin(ctx, actor.userId, `Cambió el nombre de ${p.name} a ${name.trim()}`, p.userId);
  },
});

/** Médicos activos, para el selector de asignación. */
export const medicos = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "asignarMedico");
    const profiles = await ctx.db
      .query("profiles")
      .withIndex("by_role", (q) => q.eq("role", "medico"))
      .collect();
    return profiles
      .filter((p) => p.active)
      .map((p) => ({ userId: p.userId, name: p.name, shift: p.shift ?? null }));
  },
});

/** Si ya hay administrador, la pantalla de inicio deja de ofrecer registro. */
export const setupDone = query({
  args: {},
  handler: async (ctx) => !!(await ctx.db.query("profiles").first()),
});

export const setShift = mutation({
  args: { profileId: v.id("profiles"), shift: v.optional(staffShift) },
  handler: async (ctx, { profileId, shift }) => {
    const actor = await requirePermission(ctx, "administrarUsuarios");
    const p = await ctx.db.get(profileId);
    if (!p) throw new ConvexError("No encontré la cuenta.");
    await ctx.db.patch(profileId, { shift });
    await logAdmin(ctx, actor.userId, `Turno de ${p.name}: ${shift ?? "sin turno"}`, p.userId);
  },
});
