import { FormEvent, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { errorText, Role, ROLE_LABEL, SHIFT_LABEL, StaffShift } from "./lib";

function randomPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export function Users() {
  const users = useQuery(api.users.list, {}) as any[] | undefined;
  const setRole = useMutation(api.users.setRole);
  const setShift = useMutation(api.users.setShift);
  const updateName = useMutation(api.users.updateName);
  const createStaff = useAction(api.accounts.createStaff);
  const resetPassword = useAction(api.accounts.resetPassword);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [temp, setTemp] = useState(randomPassword);

  async function save(profileId: Id<"profiles">, role: Role | "", active: boolean) {
    setError(null);
    try {
      await setRole({ profileId, role: role || undefined, active: active && !!role });
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const form = e.currentTarget;
    const f = new FormData(form);
    const email = String(f.get("email")).trim().toLowerCase();
    setBusy(true);
    try {
      await createStaff({
        name: String(f.get("name")),
        email,
        role: String(f.get("role")) as Role,
        shift: (String(f.get("shift")) || undefined) as StaffShift | undefined,
        tempPassword: temp,
      });
      setNotice(
        `Cuenta creada. Pásale estos datos: correo ${email} y contraseña temporal ${temp}. La primera vez que entre tendrá que cambiarla.`,
      );
      form.reset();
      setTemp(randomPassword());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function onReset(profileId: Id<"profiles">, name: string, email: string) {
    setError(null);
    setNotice(null);
    const pwd = randomPassword();
    try {
      await resetPassword({ profileId, tempPassword: pwd });
      setNotice(`Nueva contraseña temporal para ${name} (${email}): ${pwd}`);
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (!users) return <p className="muted">Cargando…</p>;
  return (
    <section>
      <form className="card form" onSubmit={onCreate}>
        <h2>Dar de alta a alguien del equipo</h2>
        <div className="row">
          <label>Nombre<input name="name" required placeholder="Dra. Ana Ruiz" /></label>
          <label>Correo<input name="email" type="email" required /></label>
          <label>
            Rol
            <select name="role" defaultValue="medico">
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <option key={r} value={r}>{ROLE_LABEL[r]}</option>
              ))}
            </select>
          </label>
          <label>
            Turno
            <select name="shift" defaultValue="dia">
              {(Object.keys(SHIFT_LABEL) as StaffShift[]).map((s) => (
                <option key={s} value={s}>{SHIFT_LABEL[s]}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <label>
            Contraseña temporal
            <input value={temp} onChange={(e) => setTemp(e.target.value)} minLength={8} required />
          </label>
          <button type="button" onClick={() => setTemp(randomPassword())}>Generar otra</button>
          <button className="primary" disabled={busy}>Crear cuenta</button>
        </div>
      </form>

      {notice && <p className="card notice">{notice}</p>}
      {error && <p className="error">{error}</p>}

      <div className="card">
        <h2>Equipo</h2>
        <table>
          <thead>
            <tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Turno</th><th>Activo</th><th></th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u._id}>
                <td>
                  <input
                    className="inline-edit"
                    defaultValue={u.name}
                    onBlur={(e) => {
                      if (e.target.value.trim() && e.target.value.trim() !== u.name) {
                        void run(() => updateName({ profileId: u._id, name: e.target.value }));
                      }
                    }}
                  />
                  {u.mustChangePassword && <span className="tag warn">contraseña temporal</span>}
                </td>
                <td>{u.email}</td>
                <td>
                  <select value={u.role ?? ""} onChange={(e) => save(u._id, e.target.value as Role | "", true)}>
                    <option value="">Sin rol</option>
                    {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                      <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <select
                    value={u.shift ?? ""}
                    onChange={(e) =>
                      run(() =>
                        setShift({ profileId: u._id, shift: (e.target.value || undefined) as StaffShift | undefined }),
                      )
                    }
                  >
                    <option value="">Sin turno</option>
                    {(Object.keys(SHIFT_LABEL) as StaffShift[]).map((s) => (
                      <option key={s} value={s}>{SHIFT_LABEL[s]}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={u.active}
                    disabled={!u.role}
                    onChange={(e) => save(u._id, u.role ?? "", e.target.checked)}
                  />
                </td>
                <td>
                  <button className="link" onClick={() => onReset(u._id, u.name, u.email)}>
                    Nueva contraseña
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          Para que alguien deje de entrar, quítale "Activo" (desactivar). Su historial se conserva. Para
          corregir un nombre, escríbelo encima. Nadie elige su propio rol: lo asigna el administrador.
        </p>
      </div>
    </section>
  );
}
