import { defineSchema, defineTable } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { v } from "convex/values";

export const role = v.union(
  v.literal("admin"),
  v.literal("gerente"),
  v.literal("medico"),
  v.literal("asistente"),
);

export const shift = v.union(v.literal("dia"), v.literal("noche"));
// "ambos" para quien cubre los dos turnos (gerencia, administración).
export const staffShift = v.union(v.literal("dia"), v.literal("noche"), v.literal("ambos"));

// Autorización del propietario: independiente de si el servicio se realizó.
export const authorization = v.union(
  v.literal("no_requiere"),
  v.literal("pendiente"),
  v.literal("autorizado"),
  v.literal("rechazado"),
);

const optionalText = v.optional(v.string());

// Anamnesis estructurada: lo que cuenta el propietario.
export const history = v.object({
  inicio: optionalText, // desde cuándo y cómo empezó
  alimentacion: optionalText,
  apetitoAgua: optionalText,
  digestivo: optionalText, // vómito, diarrea, heces
  urinario: optionalText,
  vacunas: optionalText,
  desparasitacion: optionalText,
  medicamentos: optionalText, // lo que toma actualmente
  antecedentes: optionalText, // enfermedades previas, cirugías
  alergias: optionalText,
  ambiente: optionalText, // dentro/fuera de casa, otros animales, viajes
  reproductivo: optionalText, // esterilizado, último celo
});

// Examen físico: lo que encuentra el médico.
export const exam = v.object({
  peso: optionalText,
  temperatura: optionalText,
  frecuenciaCardiaca: optionalText,
  frecuenciaRespiratoria: optionalText,
  mucosas: optionalText,
  tllc: optionalText,
  hidratacion: optionalText,
  condicionCorporal: optionalText,
  ganglios: optionalText,
  actitud: optionalText,
  hallazgos: optionalText,
  diagnostico: optionalText, // presuntivo
  plan: optionalText,
});

export const reportStatus = v.union(
  v.literal("borrador"),
  v.literal("en_revision"),
  v.literal("aprobado"),
);

export default defineSchema({
  ...authTables,

  // Rol y datos de trabajo de cada usuario. Un usuario sin perfil activo
  // no puede ver nada hasta que un administrador le asigne un rol.
  profiles: defineTable({
    userId: v.id("users"),
    name: v.string(),
    role: v.optional(role),
    active: v.boolean(),
    // La cuenta la creó un administrador con contraseña temporal.
    mustChangePassword: v.optional(v.boolean()),
    shift: v.optional(staffShift),
  })
    .index("by_user", ["userId"])
    .index("by_role", ["role"]),

  owners: defineTable({
    name: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    notes: v.optional(v.string()),
  }).searchIndex("search_name", { searchField: "name" }),

  pets: defineTable({
    ownerId: v.id("owners"),
    name: v.string(),
    species: v.string(),
    breed: v.optional(v.string()),
    ageYears: v.optional(v.number()),
    ageMonths: v.optional(v.number()),
    ageApprox: v.boolean(),
    microchip: v.union(v.literal("si"), v.literal("no"), v.literal("desconocido")),
    microchipNumber: v.optional(v.string()),
  }).index("by_owner", ["ownerId"]),

  cases: defineTable({
    folio: v.number(),
    petId: v.id("pets"),
    ownerId: v.id("owners"),
    medicoId: v.optional(v.id("users")),
    // Turno al que pertenece el caso. Los casos anteriores a este campo no lo tienen.
    shift: v.optional(shift),
    reason: v.string(),
    anamnesis: v.optional(v.string()),
    history: v.optional(history),
    exam: v.optional(exam),
    // Gerencia revisa el reporte antes de que se comparta con el propietario.
    reportStatus: v.optional(reportStatus),
    reportReviewedBy: v.optional(v.id("users")),
    reportReviewedAt: v.optional(v.number()),
    reportReviewNote: v.optional(v.string()),
    status: v.union(v.literal("abierto"), v.literal("cerrado"), v.literal("archivado")),
    createdBy: v.id("users"),
  })
    .index("by_status", ["status"])
    .index("by_medico_status", ["medicoId", "status"])
    .index("by_pet", ["petId"])
    .index("by_folio", ["folio"]),

  services: defineTable({
    caseId: v.id("cases"),
    name: v.string(),
    requestedBy: v.id("users"),
    authorization,
    authorizationBy: v.optional(v.id("users")),
    authorizationAt: v.optional(v.number()),
    // Cómo llegó la respuesta del propietario (llamada, WhatsApp, firma...).
    authorizationNote: v.optional(v.string()),
    performed: v.boolean(),
    performedBy: v.optional(v.id("users")),
    performedAt: v.optional(v.number()),
  }).index("by_case", ["caseId"]),

  // Videos y fotos que sube el médico (hallazgos, estudios).
  media: defineTable({
    caseId: v.id("cases"),
    storageId: v.id("_storage"),
    uploadedBy: v.id("users"),
    description: v.string(),
    contentType: v.string(),
    size: v.number(),
  }).index("by_case", ["caseId"]),

  comments: defineTable({
    caseId: v.id("cases"),
    userId: v.id("users"),
    text: v.string(),
  }).index("by_case", ["caseId"]),

  // Historial: quién cambió qué y cuándo (la fecha es _creationTime).
  events: defineTable({
    caseId: v.id("cases"),
    serviceId: v.optional(v.id("services")),
    userId: v.id("users"),
    action: v.string(),
  }).index("by_case", ["caseId"]),

  counters: defineTable({
    name: v.string(),
    value: v.number(),
  }).index("by_name", ["name"]),
});
