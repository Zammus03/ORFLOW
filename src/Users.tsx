import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { errorText, Role, ROLE_LABEL } from "./lib";

export function Users() {
  const users = useQuery(api.users.list, {}) as any[] | undefined;
  const setRole = useMutation(api.users.setRole);
  const [error, setError] = useState<string | null>(null);

  async function save(profileId: Id<"profiles">, role: Role | "", active: boolean) {
    setError(null);
    try {
      await setRole({ profileId, role: role || undefined, active: active && !!role });
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (!users) return <p className="muted">Cargando…</p>;
  return (
    <section className="card">
      <h2>Usuarios</h2>
      <p className="muted">
        Cada persona crea su cuenta en la pantalla de inicio. Después, aquí le das su rol. Sin rol
        no puede ver ningún paciente.
      </p>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Activo</th></tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u._id}>
              <td>{u.name}</td>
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
                <input
                  type="checkbox"
                  checked={u.active}
                  disabled={!u.role}
                  onChange={(e) => save(u._id, u.role ?? "", e.target.checked)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
