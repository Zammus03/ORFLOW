/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest(schema, modules);
  const make = async (name: string, role: "admin" | "gerente") => {
    const userId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { name, email: `${name}@test.mx` });
      await ctx.db.insert("profiles", { userId: id, name, role, active: true });
      return id;
    });
    return t.withIdentity({ subject: `${userId}|session` });
  };
  return { t, admin: await make("admin", "admin"), gerente: await make("gerente", "gerente") };
}

it("el admin da de alta a un médico que debe cambiar su contraseña", async () => {
  const { t, admin, gerente } = await setup();
  await expect(
    gerente.action(api.accounts.createStaff, {
      name: "Dra. Ruiz", email: "ruiz@vet.mx", role: "medico", tempPassword: "temporal123",
    }),
  ).rejects.toThrow(/permiso/);

  await admin.action(api.accounts.createStaff, {
    name: "Dra. Ruiz", email: " Ruiz@Vet.mx ", role: "medico", tempPassword: "temporal123",
  });
  await expect(
    admin.action(api.accounts.createStaff, {
      name: "Otra", email: "ruiz@vet.mx", role: "medico", tempPassword: "temporal123",
    }),
  ).rejects.toThrow(/Ya existe/);

  const profile = await t.run(async (ctx) =>
    (await ctx.db.query("profiles").collect()).find((p) => p.name === "Dra. Ruiz")!,
  );
  expect(profile.role).toBe("medico");
  expect(profile.mustChangePassword).toBe(true);
  const medicos = await admin.query(api.users.medicos, {});
  expect(medicos.map((m: any) => m.name)).toEqual(["Dra. Ruiz"]);

  const ruiz = t.withIdentity({ subject: `${profile.userId}|s` });
  await expect(
    ruiz.action(api.accounts.changePassword, { current: "incorrecta1", next: "nueva12345" }),
  ).rejects.toThrow(/actual no es correcta/);
  await ruiz.action(api.accounts.changePassword, { current: "temporal123", next: "nueva12345" });
  expect((await ruiz.query(api.users.me, {}))?.mustChangePassword).toBe(false);
  // La nueva contraseña ya es la buena.
  await expect(
    ruiz.action(api.accounts.changePassword, { current: "temporal123", next: "otra123456" }),
  ).rejects.toThrow(/actual no es correcta/);

  await admin.action(api.accounts.resetPassword, { profileId: profile._id, tempPassword: "reinicio123" });
  expect((await ruiz.query(api.users.me, {}))?.mustChangePassword).toBe(true);
});

it("no hay registro público y el primer admin solo se crea una vez", async () => {
  const t = convexTest(schema, modules);
  const { internal } = await import("./_generated/api");
  await t.action(internal.setup.createFirstAdmin, { name: "Oscar", email: "o@vet.mx", password: "segura123" });
  const profiles = await t.run((ctx) => ctx.db.query("profiles").collect());
  expect(profiles.map((p) => p.role)).toEqual(["admin"]);
  await expect(
    t.action(internal.setup.createFirstAdmin, { name: "X", email: "x@vet.mx", password: "segura123" }),
  ).rejects.toThrow(/Ya hay usuarios/);
});
