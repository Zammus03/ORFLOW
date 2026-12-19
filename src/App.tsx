import { useEffect, useState } from "react";
import { Authenticated, AuthLoading, Unauthenticated, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { Login } from "./Login";
import { CaseList } from "./CaseList";
import { CaseDetail } from "./CaseDetail";
import { NewCase } from "./NewCase";
import { Users } from "./Users";
import { ChangePassword } from "./ChangePassword";
import { Report } from "./Report";
import { Inbox } from "./Inbox";
import { can, Me, ROLE_LABEL } from "./lib";

export default function App() {
  return (
    <>
      <AuthLoading>
        <p className="center muted">Cargando…</p>
      </AuthLoading>
      <Unauthenticated>
        <Login />
      </Unauthenticated>
      <Authenticated>
        <Shell />
      </Authenticated>
    </>
  );
}

type View = { name: "cases" } | { name: "new" } | { name: "case"; id: Id<"cases"> } | { name: "users" } | { name: "password" } | { name: "report"; id: Id<"cases">; reportId?: Id<"reports"> } | { name: "inbox" };

function Shell() {
  const me = useQuery(api.users.me, {}) as Me | null | undefined;
  const ensureProfile = useMutation(api.users.ensureProfile);
  const { signOut } = useAuthActions();
  const [view, setView] = useState<View>({ name: "inbox" });

  useEffect(() => {
    if (me && !me.hasProfile) void ensureProfile({});
  }, [me, ensureProfile]);

  if (!me) return <p className="center muted">Cargando…</p>;

  return (
    <div className="app">
      <header className="no-print">
        <button className="brand" onClick={() => setView({ name: "inbox" })}>
          OrFlow
        </button>
        <nav>
          {me.role && (
            <button onClick={() => setView({ name: "inbox" })}>
              {me.role === "medico" ? "Mi día" : "Bandeja"}
            </button>
          )}
          {me.role && (
            <button onClick={() => setView({ name: "cases" })}>
              {me.role === "medico" ? "Mis pacientes" : "Casos"}
            </button>
          )}
          {can(me, "registrarPacientes") && (
            <button onClick={() => setView({ name: "new" })}>+ Nuevo caso</button>
          )}
          {can(me, "administrarUsuarios") && (
            <button onClick={() => setView({ name: "users" })}>Usuarios</button>
          )}
        </nav>
        <div className="who">
          <span>
            {me.name} {me.role && <small>· {ROLE_LABEL[me.role]}</small>}
          </span>
          <button className="link" onClick={() => setView({ name: "password" })}>
            Contraseña
          </button>
          <button className="link" onClick={() => void signOut()}>
            Salir
          </button>
        </div>
      </header>
      <main>
        {me.mustChangePassword ? (
          <ChangePassword forced />
        ) : view.name === "password" ? (
          <ChangePassword forced={false} />
        ) : !me.role ? (
          <div className="card">
            <h2>Tu cuenta está lista</h2>
            <p>
              Un administrador tiene que asignarte un rol (médico, gerente o asistente) antes de que
              puedas ver pacientes. Avísale y vuelve a entrar.
            </p>
          </div>
        ) : view.name === "new" ? (
          <NewCase me={me} onCreated={(id) => setView({ name: "case", id })} />
        ) : view.name === "case" ? (
          <CaseDetail
            me={me}
            caseId={view.id}
            onBack={() => setView({ name: "cases" })}
            onOpenReport={() => setView({ name: "report", id: view.id })}
            onPrintReport={(reportId) => setView({ name: "report", id: view.id, reportId })}
          />
        ) : view.name === "report" ? (
          <Report caseId={view.id} reportId={view.reportId} onBack={() => setView({ name: "case", id: view.id })} />
        ) : view.name === "users" ? (
          <Users />
        ) : view.name === "inbox" ? (
          <Inbox me={me} onOpen={(id) => setView({ name: "case", id })} />
        ) : (
          <CaseList me={me} onOpen={(id) => setView({ name: "case", id })} />
        )}
      </main>
    </div>
  );
}
