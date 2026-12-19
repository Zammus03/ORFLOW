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
  | "cambiarEstadoClinico"
  | "gestionarEstudios"
  | "editarIngreso"
  | "registrarHospital"
  | "cambiarEstadoCaso"
  | "administrarUsuarios"
  | "verAdministracion";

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
  gerente: "Manager",
  medico: "Médico",
  asistente: "Asistente médico",
};

export const AUTH_LABEL = {
  no_requiere: "No requiere autorización",
  pendiente: "Pendiente de autorización",
  en_conversacion: "En conversación",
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

export const CLINICAL_LABEL = {
  pendiente: "Pendiente",
  en_tratamiento: "En tratamiento",
  hospitalizado: "Hospitalizado",
  listo: "Listo",
  entregado: "Regresó",
} as const;
export type ClinicalStatus = keyof typeof CLINICAL_LABEL;

export const PRIORITY_LABEL = { baja: "Baja", normal: "Normal", alta: "Alta", urgente: "Urgente" } as const;
export type Priority = keyof typeof PRIORITY_LABEL;

export const SEX_LABEL = { macho: "Macho", hembra: "Hembra", desconocido: "Sin registrar" } as const;

export const STUDY_LABEL = {
  laboratorio: "Laboratorio",
  rayos_x: "Rayos X",
  ultrasonido: "Ultrasonido",
  mri: "MRI",
  externo: "Estudio externo",
  especializado: "Estudio especializado",
} as const;
export const STUDY_STATUS_LABEL = {
  solicitado: "Solicitado",
  en_proceso: "En proceso",
  con_resultado: "Con resultado",
  cancelado: "Cancelado",
} as const;

export const EXTERNAL_CATEGORY_LABEL = {
  especialista: "Especialista",
  estudio_externo: "Estudio externo",
  otro: "Otro servicio",
} as const;
export const EXTERNAL_STATUS_LABEL = {
  solicitado: "Solicitado",
  enviado: "Enviado / en curso",
  con_resultado: "Con resultado",
  cancelado: "Cancelado",
} as const;

export const REPORT_TYPE_LABEL = {
  diagnostico: "Diagnóstico",
  evolucion: "Evolución",
  hospitalizacion: "Hospitalización",
  resultado_estudio: "Resultado de estudio",
  procedimiento: "Procedimiento",
  seguimiento: "Seguimiento",
  general: "Reporte general",
} as const;
export const REVIEW_LABEL = {
  borrador: "Borrador",
  en_revision: "En revisión del manager",
  aprobado: "Aprobado",
  devuelto: "Devuelto para corregir",
} as const;

/** "1", "0001" u "OV_2026_0001" encuentran el mismo caso. */
export function matchesCase(c: { code: string; folio: number }, q: string) {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  if (/^\d+$/.test(t)) return c.folio === Number(t);
  return c.code.toLowerCase().includes(t);
}

export function priorityClass(p: string) {
  return p === "urgente" ? "bad" : p === "alta" ? "warn" : "";
}

/**
 * "Luna Smith": nombre de la mascota con el apellido del propietario, solo
 * para mostrar. En la base son registros separados.
 */
export function petFull(petName: string | undefined, ownerName: string | undefined) {
  const last = (ownerName ?? "").trim().split(/\s+/).filter(Boolean);
  const surname = last.length > 1 ? last[last.length - 1] : last[0] ?? "";
  return [petName, surname].filter(Boolean).join(" ");
}

export const SURGERY_STATUS_LABEL = {
  propuesta: "Propuesta (falta autorización)",
  programada: "Programada",
  en_curso: "En curso",
  realizada: "Realizada",
  cancelada: "Cancelada",
} as const;
export type SurgeryStatus = keyof typeof SURGERY_STATUS_LABEL;
