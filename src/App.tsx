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
import { DoctorHome, ManagerHome } from "./Home";
import { ManagerInbox } from "./ManagerInbox";
import { Authorizations } from "./Authorizations";
import { ReportReview } from "./ReportReview";
import { NotificationBell } from "./Notifications";
import { Logo } from "./Logo";
import { AdminDashboard, Audit } from "./Admin";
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

type View =
  | { name: "home" }
  | { name: "bandeja" }
  | { name: "autorizaciones" }
  | { name: "cases" }
  | { name: "new" }
  | { name: "users" }
  | { name: "password" }
  | { name: "stats" }
  | { name: "audit" }
  | { name: "case"; id: Id<"cases"> }
  | { name: "report"; id: Id<"cases">; reportId?: Id<"reports">; prescriptionId?: Id<"prescriptions">; mode?: "anamnesis" }
  | { name: "review"; id: Id<"cases">; reportId: Id<"reports"> };

function Shell() {
  const me = useQuery(api.users.me, {}) as Me | null | undefined;
  const ensureProfile = useMutation(api.users.ensureProfile);
  const { signOut } = useAuthActions();
  const [view, setView] = useState<View>({ name: "home" });
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (me && !me.hasProfile) void ensureProfile({});
  }, [me, ensureProfile]);

  if (!me) return <p className="center muted">Cargando…</p>;
  const manager = can(me, "revisarReporte");
  const openCase = (id: Id<"cases">) => setView({ name: "case", id });
  const navBtn = (name: View["name"], label: string) => (
    <button className={view.name === name ? "on" : ""} onClick={() => setView({ name } as View)}>{label}</button>
  );

  return (
    <div className="app">
      <header className="no-print">
        <button className="brand" onClick={() => setView({ name: "home" })}>
          <Logo size={30} /> OrFlow
        </button>
        {me.role && !me.mustChangePassword && (
          <nav>
            {navBtn("home", me.role === "medico" ? "Mis pacientes" : "Inicio")}
            {manager && navBtn("bandeja", "Bandeja")}
            {can(me, "registrarAutorizacion") && navBtn("autorizaciones", "Autorizaciones")}
            {navBtn("cases", "Casos")}
            {can(me, "registrarPacientes") && navBtn("new", "+ Nuevo caso")}
            {can(me, "administrarUsuarios") && navBtn("users", "Usuarios")}
            {can(me, "verAdministracion") && navBtn("stats", "Estadísticas")}
            {can(me, "verAdministracion") && navBtn("audit", "Auditoría")}
          </nav>
        )}
        <div className="who">
          <span className="muted small today">
            {new Date().toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })}
          </span>
          {me.role && <NotificationBell onOpenCase={openCase} />}
          <div className="profile">
            <button className="profile-btn" onClick={() => setMenu(!menu)}>
              <span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span>
              <span className="profile-name">
                {me.name}
                {me.role && <small>{ROLE_LABEL[me.role]}</small>}
              </span>
            </button>
            {menu && (
              <div className="profile-menu" onClick={() => setMenu(false)}>
                <button onClick={() => setView({ name: "password" })}>Cambiar contraseña</button>
                <button onClick={() => void signOut()}>Salir</button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main>
        {me.mustChangePassword ? (
          <ChangePassword forced />
        ) : view.name === "password" ? (
          <ChangePassword forced={false} />
        ) : !me.role ? (
          <div className="card">
            <h2>Tu cuenta no tiene rol</h2>
            <p>Pide al administrador que te asigne un rol para poder ver pacientes.</p>
          </div>
        ) : view.name === "new" ? (
          <NewCase me={me} onCreated={openCase} />
        ) : view.name === "case" ? (
          <CaseDetail
            me={me}
            caseId={view.id}
            onBack={() => setView({ name: "home" })}
            onOpenReport={() => setView({ name: "report", id: view.id })}
            onPrintReport={(reportId) =>
              manager
                ? setView({ name: "review", id: view.id, reportId })
                : setView({ name: "report", id: view.id, reportId })
            }
            onPrintPrescription={(prescriptionId) => setView({ name: "report", id: view.id, prescriptionId })}
            onPrintAnamnesis={() => setView({ name: "report", id: view.id, mode: "anamnesis" })}
          />
        ) : view.name === "report" ? (
          <Report
            caseId={view.id}
            reportId={view.reportId}
            prescriptionId={view.prescriptionId}
            mode={view.mode}
            onBack={() => setView({ name: "case", id: view.id })}
          />
        ) : view.name === "review" ? (
          <ReportReview
            caseId={view.id}
            reportId={view.reportId}
            onBack={() => setView({ name: "bandeja" })}
            onOpenCase={() => setView({ name: "case", id: view.id })}
            onPrint={() => setView({ name: "report", id: view.id, reportId: view.reportId })}
          />
        ) : view.name === "stats" ? (
          <AdminDashboard />
        ) : view.name === "audit" ? (
          <Audit onOpenCase={openCase} />
        ) : view.name === "users" ? (
          <Users />
        ) : view.name === "bandeja" ? (
          <ManagerInbox onOpen={openCase} onReview={(id, reportId) => setView({ name: "review", id, reportId })} />
        ) : view.name === "autorizaciones" ? (
          <Authorizations onOpen={openCase} />
        ) : view.name === "cases" ? (
          <CaseList me={me} onOpen={openCase} />
        ) : manager ? (
          <ManagerHome onOpen={openCase} onGo={(name) => setView({ name } as View)} />
        ) : (
          <DoctorHome me={me} onOpen={openCase} />
        )}
      </main>
    </div>
  );
}
