import { FormEvent, useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";

export function Login() {
  const { signIn } = useAuthActions();
  const [flow, setFlow] = useState<"signIn" | "signUp">("signIn");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Con un administrador ya creado, las cuentas las da de alta él.
  const setupDone = useQuery(api.users.setupDone, {});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const data = new FormData(e.currentTarget);
    data.set("flow", flow);
    try {
      await signIn("password", data);
    } catch {
      setError(
        flow === "signIn"
          ? "Correo o contraseña incorrectos."
          : "No se pudo crear la cuenta. Revisa que la contraseña tenga al menos 8 caracteres o que el correo no esté registrado.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={onSubmit}>
        <h1>OrFlow</h1>
        <p className="muted">Organizando para tener más.</p>
        {flow === "signUp" && (
          <label>
            Nombre completo
            <input name="name" required autoComplete="name" />
          </label>
        )}
        <label>
          Correo
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Contraseña
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete={flow === "signIn" ? "current-password" : "new-password"}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          {flow === "signIn" ? "Entrar" : "Crear cuenta"}
        </button>
        {setupDone === false && (
        <button
          type="button"
          className="link"
          onClick={() => setFlow(flow === "signIn" ? "signUp" : "signIn")}
        >
          {flow === "signIn" ? "Primera vez: crear la cuenta del administrador" : "Ya tengo cuenta"}
        </button>
        )}
        {setupDone && (
          <p className="muted small">¿No tienes cuenta u olvidaste tu contraseña? Pídesela al administrador.</p>
        )}
      </form>
    </div>
  );
}
