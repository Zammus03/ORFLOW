import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      profile(params) {
        const name = String(params.name ?? "").trim();
        return {
          email: String(params.email).trim().toLowerCase(),
          ...(name ? { name } : {}),
        };
      },
    }),
  ],
});
