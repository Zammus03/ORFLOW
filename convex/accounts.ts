import { getAuthUserId, createAccount, modifyAccountCredentials, retrieveAccount, invalidateSessions } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { can } from "./lib/access";
import { role, staffShift } from "./schema";
// Importar auth registra el proveedor de contraseñas para estas acciones.
import "./auth";

const MIN_PASSWORD = 8;

function checkPassword(p: string) {
  if (p.length < MIN_PASSWORD) {
    throw new ConvexError(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`);
  }
}

export const callerProfile = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    const user = await ctx.db.get(userId);
    return { profile, email: user?.email ?? null };
  },
});

export const profileWithEmail = internalQuery({
  args: { profileId: v.id("profiles") },
  handler: async (ctx, { profileId }) => {
    const profile = await ctx.db.get(profileId);
    if (!profile) return null;
    const user = await ctx.db.get(profile.userId);
    return { profile, email: user?.email ?? null };
  },
});

export const emailTaken = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) =>
    !!(await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .first()),
});

export const saveProfile = internalMutation({
  args: {
    userId: v.id("users"),
    name: v.string(),
    role,
    shift: v.optional(staffShift),
    createdBy: v.id("users"),
  },
  handler: async (ctx, { createdBy, ...args }) => {
    await ctx.db.insert("profiles", { ...args, active: true, mustChangePassword: true });
    await ctx.db.insert("adminEvents", {
      userId: createdBy,
      action: `Creó la cuenta de ${args.name} (${args.role})`,
      targetUserId: args.userId,
    });
  },
});

export const logReset = internalMutation({
  args: { userId: v.id("users"), targetUserId: v.id("users"), name: v.string() },
  handler: async (ctx, { userId, targetUserId, name }) => {
    await ctx.db.insert("adminEvents", { userId, action: `Generó contraseña temporal para ${name}`, targetUserId });
  },
});

export const setMustChange = internalMutation({
  args: { profileId: v.id("profiles"), value: v.boolean() },
  handler: async (ctx, { profileId, value }) => {
    await ctx.db.patch(profileId, { mustChangePassword: value });
  },
});

async function requireAdmin(ctx: any): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Inicia sesión para continuar.");
  const { profile } = await ctx.runQuery(internal.accounts.callerProfile, { userId });
  if (!profile?.active || !can(profile.role, "administrarUsuarios")) {
    throw new ConvexError("No tienes permiso para esta acción.");
  }
  return userId;
}

/** El administrador da de alta a alguien del equipo con contraseña temporal. */
export const createStaff = action({
  args: {
    name: v.string(),
    email: v.string(),
    role,
    shift: v.optional(staffShift),
    tempPassword: v.string(),
  },
  handler: async (ctx, args) => {
    const adminId = await requireAdmin(ctx);
    const name = args.name.trim();
    const email = args.email.trim().toLowerCase();
    if (!name) throw new ConvexError("Escribe el nombre.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ConvexError("El correo no es válido.");
    checkPassword(args.tempPassword);
    if (await ctx.runQuery(internal.accounts.emailTaken, { email })) {
      throw new ConvexError("Ya existe una cuenta con ese correo.");
    }
    const { user } = await createAccount(ctx, {
      provider: "password",
      account: { id: email, secret: args.tempPassword },
      profile: { email, name },
    });
    await ctx.runMutation(internal.accounts.saveProfile, {
      userId: user._id as Id<"users">,
      name,
      role: args.role,
      shift: args.shift,
      createdBy: adminId,
    });
  },
});

/** Nueva contraseña temporal para alguien que olvidó la suya. */
export const resetPassword = action({
  args: { profileId: v.id("profiles"), tempPassword: v.string() },
  handler: async (ctx, { profileId, tempPassword }) => {
    const adminId = await requireAdmin(ctx);
    checkPassword(tempPassword);
    const found = await ctx.runQuery(internal.accounts.profileWithEmail, { profileId });
    if (!found?.email) throw new ConvexError("No encontré la cuenta.");
    await modifyAccountCredentials(ctx, {
      provider: "password",
      account: { id: found.email, secret: tempPassword },
    });
    await invalidateSessions(ctx, { userId: found.profile.userId });
    await ctx.runMutation(internal.accounts.setMustChange, { profileId, value: true });
    await ctx.runMutation(internal.accounts.logReset, {
      userId: adminId,
      targetUserId: found.profile.userId,
      name: found.profile.name,
    });
  },
});

/** Cada persona cambia su contraseña (obligatorio si era temporal). */
export const changePassword = action({
  args: { current: v.string(), next: v.string() },
  handler: async (ctx, { current, next }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Inicia sesión para continuar.");
    checkPassword(next);
    if (next === current) throw new ConvexError("La nueva contraseña debe ser diferente.");
    const { profile, email } = await ctx.runQuery(internal.accounts.callerProfile, { userId });
    if (!email) throw new ConvexError("Tu cuenta no tiene correo.");
    try {
      await retrieveAccount(ctx, { provider: "password", account: { id: email, secret: current } });
    } catch {
      throw new ConvexError("La contraseña actual no es correcta.");
    }
    await modifyAccountCredentials(ctx, {
      provider: "password",
      account: { id: email, secret: next },
    });
    if (profile) {
      await ctx.runMutation(internal.accounts.setMustChange, { profileId: profile._id, value: false });
    }
  },
});
