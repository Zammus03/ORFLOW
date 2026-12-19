import { createAccount } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { role, staffShift } from "./schema";
import "./auth";

/**
 * Crea la cuenta del primer administrador en una instalación nueva. Solo se
 * corre desde la terminal o el panel de Convex, nunca desde la app:
 *
 *   npx convex run setup:createFirstAdmin '{"name":"…","email":"…","password":"…"}'
 */
export const createFirstAdmin = internalAction({
  args: { name: v.string(), email: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    if (await ctx.runQuery(internal.setup.hasProfiles, {})) {
      throw new ConvexError("Ya hay usuarios; las cuentas nuevas las crea el administrador en la app.");
    }
    if (args.password.length < 8) throw new ConvexError("La contraseña debe tener al menos 8 caracteres.");
    const email = args.email.trim().toLowerCase();
    const { user } = await createAccount(ctx, {
      provider: "password",
      account: { id: email, secret: args.password },
      profile: { email, name: args.name.trim() },
    });
    await ctx.runMutation(internal.setup.saveAdmin, { userId: user._id as Id<"users">, name: args.name.trim() });
    return "Administrador creado. Ya puedes entrar a OrFlow.";
  },
});

export const hasProfiles = internalQuery({
  args: {},
  handler: async (ctx) => !!(await ctx.db.query("profiles").first()),
});

export const saveAdmin = internalMutation({
  args: { userId: v.id("users"), name: v.string() },
  handler: async (ctx, { userId, name }) => {
    await ctx.db.insert("profiles", { userId, name, role: "admin", active: true });
  },
});

export const firstAdmin = internalQuery({
  args: {},
  handler: async (ctx) =>
    (await ctx.db.query("profiles").collect()).find((p) => p.role === "admin" && p.active)?.userId ?? null,
});

/**
 * Crea una cuenta de personal desde la terminal (para preparar una instalación
 * nueva). Lo normal es que el administrador las cree en la app.
 *
 *   npx convex run setup:createStaffFromCli '{"name":"…","email":"…","password":"…","role":"medico"}'
 */
export const createStaffFromCli = internalAction({
  args: {
    name: v.string(),
    email: v.string(),
    password: v.string(),
    role,
    shift: v.optional(staffShift),
  },
  handler: async (ctx, args) => {
    const adminId = await ctx.runQuery(internal.setup.firstAdmin, {});
    if (!adminId) throw new ConvexError("Primero crea el administrador con setup:createFirstAdmin.");
    if (args.password.length < 8) throw new ConvexError("La contraseña debe tener al menos 8 caracteres.");
    const email = args.email.trim().toLowerCase();
    if (await ctx.runQuery(internal.accounts.emailTaken, { email })) throw new ConvexError("Ese correo ya tiene cuenta.");
    const { user } = await createAccount(ctx, {
      provider: "password",
      account: { id: email, secret: args.password },
      profile: { email, name: args.name.trim() },
    });
    await ctx.runMutation(internal.accounts.saveProfile, {
      userId: user._id as Id<"users">,
      name: args.name.trim(),
      role: args.role,
      shift: args.shift,
      createdBy: adminId,
    });
    return `Cuenta creada para ${email}.`;
  },
});
