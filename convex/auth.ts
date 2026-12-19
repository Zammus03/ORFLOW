import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      profile(params) {
        // No hay registro público: las cuentas las crea el administrador
        // (accounts.createStaff) y la primera con setup:createFirstAdmin.
        if (params.flow === "signUp") {
          throw new ConvexError("El registro está cerrado. Pide tu cuenta al administrador.");
        }
        const name = String(params.name ?? "").trim();
        return {
          email: String(params.email).trim().toLowerCase(),
          ...(name ? { name } : {}),
        };
      },
    }),
  ],
});
