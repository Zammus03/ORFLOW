import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { Authorizations } from "./Authorizations";
import { fmtDate, PRIORITY_LABEL, priorityClass, REPORT_TYPE_LABEL } from "./lib";

type Cat = "reportes" | "autorizaciones" | "traducciones" | "emergencias" | "pendientes";
type Open = (id: Id<"cases">) => void;
type Review = (caseId: Id<"cases">, reportId: Id<"reports">) => void;

/** Bandeja tipo correo: categorías a la izquierda, lista a la derecha. */
export function ManagerInbox({ onOpen, onReview }: { onOpen: Open; onReview: Review }) {
  const data = useQuery(api.cases.inbox, {}) as any;
  const auths = useQuery(api.services.pending, {}) as any[] | undefined;
  const [cat, setCat] = useState<Cat>("reportes");
  if (data === undefined) return <p className="muted">Cargando…</p>;

  const pendientes = [
    ...data.porEnviar.map((r: any) => ({ key: r._id, kind: "enviar", r })),
    ...data.sinMedico.map((c: any) => ({ key: `sm${c._id}`, kind: "sinmedico", c })),
    ...data.estudios.map((c: any) => ({ key: `es${c._id}`, kind: "estudios", c })),
  ];
  const cats: [Cat, string, number][] = [
    ["reportes", "Reportes pendientes", data.reports.length],
    ["autorizaciones", "Autorizaciones", auths?.length ?? 0],
    ["traducciones", "Traducciones", 0],
    ["emergencias", "Emergencias", data.emergencias.length],
    ["pendientes", "Pendientes", pendientes.length],
  ];

  return (
    <section className="mail">
      <nav className="mail-cats">
        {cats.map(([key, label, n]) => (
          <button key={key} className={cat === key ? "on" : ""} onClick={() => setCat(key)}>
            <span>{label}</span>
            {n > 0 && <span className={`count ${key === "emergencias" ? "alert" : ""}`}>{n}</span>}
          </button>
        ))}
      </nav>
      <div className="mail-list">
        {cat === "reportes" && (
          <List empty="No hay reportes por revisar.">
            {data.reports.map((r: any) => (
              <li key={r._id} onClick={() => onReview(r.case._id, r._id)}>
                <div className="mail-row">
                  <strong>{r.case.petName}</strong>
                  <span className="muted">{r.case.code}</span>
                  <span className="mail-date">{r.submittedAt ? fmtDate(r.submittedAt) : ""}</span>
                </div>
                <div className="muted">
                  {REPORT_TYPE_LABEL[r.type as keyof typeof REPORT_TYPE_LABEL]} · {r.authorName}
                  {r.body ? ` · ${r.body.slice(0, 90)}${r.body.length > 90 ? "…" : ""}` : ""}
                </div>
              </li>
            ))}
          </List>
        )}
        {cat === "autorizaciones" && <Authorizations onOpen={onOpen} embedded />}
        {cat === "traducciones" && (
          <div className="card">
            <p>Aquí llegará lo que necesita pasarse al inglés cuando activemos la IA.</p>
            <p className="muted small">Por ahora el manager escribe el mensaje para el propietario en la revisión de cada reporte.</p>
          </div>
        )}
        {cat === "emergencias" && (
          <List empty="Sin emergencias.">
            {data.emergencias.map((c: any) => (
              <li key={c._id} onClick={() => onOpen(c._id)}>
                <div className="mail-row">
                  <strong>{c.petName}</strong>
                  <span className="muted">{c.code}</span>
                  <span className={`tag ${priorityClass(c.priority)}`}>{PRIORITY_LABEL[c.priority as keyof typeof PRIORITY_LABEL]}</span>
                </div>
                <div className="muted">{c.ownerName} · {c.medicoName ?? "Sin médico"}</div>
              </li>
            ))}
          </List>
        )}
        {cat === "pendientes" && (
          <List empty="Nada pendiente.">
            {pendientes.map((p: any) =>
              p.kind === "enviar" ? (
                <li key={p.key} onClick={() => onReview(p.r.case._id, p.r._id)}>
                  <div className="mail-row"><strong>{p.r.case.petName}</strong><span className="muted">{p.r.case.code}</span></div>
                  <div className="muted">Reporte aprobado sin enviar al propietario</div>
                </li>
              ) : (
                <li key={p.key} onClick={() => onOpen(p.c._id)}>
                  <div className="mail-row"><strong>{p.c.petName}</strong><span className="muted">{p.c.code}</span></div>
                  <div className="muted">{p.kind === "sinmedico" ? "Sin médico asignado" : `${p.c.count} estudio(s) pendientes`}</div>
                </li>
              ),
            )}
          </List>
        )}
      </div>
    </section>
  );
}

function List({ children, empty }: { children: React.ReactNode[]; empty: string }) {
  return children.length ? <ul className="mail-items">{children}</ul> : <p className="muted">{empty}</p>;
}
