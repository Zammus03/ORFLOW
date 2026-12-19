import { FormEvent, useState } from "react";
import { useAction } from "convex/react";
import { api } from "../convex/_generated/api";
import { errorText } from "./lib";

export function ChangePassword({ forced, onDone }: { forced: boolean; onDone?: () => void }) {
  const change = useAction(api.accounts.changePassword);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const f = new FormData(form);
    const next = String(f.get("next"));
    if (next !== String(f.get("confirm"))) {
      setError("Las dos contraseñas nuevas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      await change({ current: String(f.get("current")), next });
      form.reset();
      setOk(true);
      onDone?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form narrow" onSubmit={onSubmit}>
      <h2>{forced ? "Crea tu contraseña" : "Cambiar contraseña"}</h2>
      {forced && (
        <p className="muted">
          Entraste con una contraseña temporal. Elige una nueva que solo tú conozcas para continuar.
        </p>
      )}
      <label>
        Contraseña {forced ? "temporal" : "actual"}
        <input name="current" type="password" required autoComplete="current-password" />
      </label>
      <label>
        Nueva contraseña (mínimo 8 caracteres)
        <input name="next" type="password" required minLength={8} autoComplete="new-password" />
      </label>
      <label>
        Repite la nueva contraseña
        <input name="confirm" type="password" required minLength={8} autoComplete="new-password" />
      </label>
      {error && <p className="error">{error}</p>}
      {ok && !forced && <p className="ok">Listo, tu contraseña cambió.</p>}
      <button className="primary" disabled={busy}>Guardar</button>
    </form>
  );
}
