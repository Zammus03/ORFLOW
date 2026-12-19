import { FormEvent, useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { Logo } from "./Logo";

/**
 * Solo correo y contraseña. Sin registro ni selector de rol: el sistema sabe
 * el rol de cada persona después de que entra.
 */
export function Login() {
  const { signIn } = useAuthActions();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const data = new FormData(e.currentTarget);
    data.set("flow", "signIn");
    try {
      await signIn("password", data);
    } catch {
      setError("Correo o contraseña incorrectos.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={onSubmit}>
        <div className="login-brand">
          <Logo />
          <div>
            <h1>OrFlow</h1>
            <p className="muted">Organizando para tener más.</p>
          </div>
        </div>
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Contraseña
          <input name="password" type="password" required autoComplete="current-password" />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>Entrar</button>
        <p className="muted small">¿No tienes cuenta u olvidaste tu contraseña? Pídesela al administrador.</p>
      </form>
      <p className="motto">“Automatizamos procesos, no decisiones.”</p>
    </div>
  );
}
