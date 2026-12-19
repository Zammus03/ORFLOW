import { ConvexError } from "convex/values";

export type Role = "admin" | "gerente" | "medico" | "asistente";
export type Permission =
  | "verTodosLosCasos"
  | "registrarPacientes"
  | "asignarMedico"
  | "agregarServicio"
  | "registrarAutorizacion"
  | "marcarRealizado"
  | "comentar"
  | "registrarClinica"
  | "revisarReporte"
  | "cambiarEstadoCaso"
  | "administrarUsuarios";

export type Me = {
  userId: string;
  email: string | null;
  name: string;
  role: Role | null;
  hasProfile: boolean;
  mustChangePassword: boolean;
  shift: StaffShift | null;
  permissions: Record<Permission, readonly Role[]>;
};

/** Solo para mostrar u ocultar botones; el servidor vuelve a validar todo. */
export function can(me: Me, p: Permission) {
  return !!me.role && me.permissions[p].includes(me.role);
}

export type Shift = "dia" | "noche";
export type StaffShift = Shift | "ambos";

export const SHIFT_LABEL: Record<StaffShift, string> = {
  dia: "Día",
  noche: "Noche",
  ambos: "Ambos turnos",
};

/** Horario de los turnos (hora local). Cámbialo aquí si la clínica usa otro. */
export const DAY_SHIFT_START = 8; // 8:00
export const NIGHT_SHIFT_START = 20; // 20:00

export function currentShift(now = new Date()): Shift {
  const h = now.getHours();
  return h >= DAY_SHIFT_START && h < NIGHT_SHIFT_START ? "dia" : "noche";
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador",
  gerente: "Gerente",
  medico: "Médico",
  asistente: "Asistente",
};

export const AUTH_LABEL = {
  no_requiere: "No requiere autorización",
  pendiente: "Pendiente de autorización",
  autorizado: "Autorizado",
  rechazado: "Rechazado",
} as const;

export function errorText(e: unknown) {
  if (e instanceof ConvexError) return String(e.data);
  if (e instanceof Error) return e.message;
  return "Ocurrió un error.";
}

export function fmtDate(ms: number) {
  return new Date(ms).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });
}

export function fmtAge(p: { ageYears?: number; ageMonths?: number; ageApprox: boolean }) {
  const parts = [];
  if (p.ageYears) parts.push(`${p.ageYears} año${p.ageYears === 1 ? "" : "s"}`);
  if (p.ageMonths) parts.push(`${p.ageMonths} mes${p.ageMonths === 1 ? "" : "es"}`);
  if (!parts.length) return "Edad no registrada";
  return (p.ageApprox ? "≈ " : "") + parts.join(" ");
}
