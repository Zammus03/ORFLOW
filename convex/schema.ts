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
  v.literal("en_conversacion"),
  v.literal("autorizado"),
  v.literal("rechazado"),
);

// Hitos de la línea de actividad del caso.
export const eventKind = v.union(
  v.literal("llegada"),
  v.literal("asignado"),
  v.literal("consulta"),
  v.literal("estudio"),
  v.literal("diagnostico"),
  v.literal("tratamiento"),
  v.literal("cirugia"),
  v.literal("reporte"),
  v.literal("autorizacion"),
  v.literal("hospitalizacion"),
  v.literal("listo"),
  v.literal("regreso"),
);

export const hospitalNoteKind = v.union(
  v.literal("evolucion"),
  v.literal("alimentacion"),
  v.literal("medicamento"),
  v.literal("incidente"),
  v.literal("observacion"),
  v.literal("reporte_dia"),
  v.literal("reporte_noche"),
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

export const sex = v.union(v.literal("macho"), v.literal("hembra"), v.literal("desconocido"));
export const priority = v.union(
  v.literal("baja"),
  v.literal("normal"),
  v.literal("alta"),
  v.literal("urgente"),
);
// Dónde va el paciente en su atención. "Necesita estudios" y "requiere
// autorización" no se guardan aquí: salen de los estudios y servicios pendientes.
export const clinicalStatus = v.union(
  v.literal("pendiente"),
  v.literal("en_tratamiento"),
  v.literal("hospitalizado"),
  v.literal("listo"),
  v.literal("entregado"), // regresó con su dueño / a San Diego
);

export const studyType = v.union(
  v.literal("laboratorio"),
  v.literal("rayos_x"),
  v.literal("ultrasonido"),
  v.literal("mri"),
  v.literal("externo"),
  v.literal("especializado"),
);
export const studyStatus = v.union(
  v.literal("solicitado"),
  v.literal("en_proceso"),
  v.literal("con_resultado"),
  v.literal("cancelado"),
);
export const externalCategory = v.union(
  v.literal("especialista"),
  v.literal("estudio_externo"),
  v.literal("otro"),
);
export const externalStatus = v.union(
  v.literal("solicitado"),
  v.literal("enviado"),
  v.literal("con_resultado"),
  v.literal("cancelado"),
);
export const reportType = v.union(
  v.literal("diagnostico"),
  v.literal("evolucion"),
  v.literal("hospitalizacion"),
  v.literal("resultado_estudio"),
  v.literal("procedimiento"),
  v.literal("seguimiento"),
  v.literal("general"),
);
export const reviewStatus = v.union(
  v.literal("borrador"),
  v.literal("en_revision"),
  v.literal("aprobado"),
  v.literal("devuelto"),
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
    sex: v.optional(sex),
    weight: v.optional(v.string()), // peso actual, el último registrado
  }).index("by_owner", ["ownerId"]),

  cases: defineTable({
    folio: v.number(),
    // Código visible, por ejemplo OV_2026_0001. Los casos anteriores no lo tienen.
    code: v.optional(v.string()),
    priority: v.optional(priority),
    clinicalStatus: v.optional(clinicalStatus),
    statusChangedAt: v.optional(v.number()),
    // Se marcó listo sin estudios ni tratamientos: fue solo consulta.
    onlyConsult: v.optional(v.boolean()),
    // Resumen actual de la hospitalización.
    hospital: v.optional(
      v.object({
        estado: v.optional(v.string()),
        alimentacion: v.optional(v.string()),
        medicamentos: v.optional(v.string()),
        observaciones: v.optional(v.string()),
      }),
    ),
    weight: v.optional(v.string()), // peso al ingreso
    // Información que llega del lado de San Diego.
    sdComments: v.optional(v.string()),
    sdInfo: v.optional(v.string()),
    petId: v.id("pets"),
    ownerId: v.id("owners"),
    medicoId: v.optional(v.id("users")),
    // Turno al que pertenece el caso. Los casos anteriores a este campo no lo tienen.
    shift: v.optional(shift),
    reason: v.string(),
    anamnesis: v.optional(v.string()),
    history: v.optional(history),
    exam: v.optional(exam),
    // Campos de la primera versión del reporte único; ya no se usan.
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
    reason: v.optional(v.string()),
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

  studies: defineTable({
    caseId: v.id("cases"),
    type: studyType,
    reason: v.string(),
    requestedBy: v.id("users"),
    status: studyStatus,
    result: v.optional(v.string()),
    resultBy: v.optional(v.id("users")),
    resultAt: v.optional(v.number()),
    comments: v.optional(v.string()),
    // Lo marcó administración/manager al registrar el caso.
    atIntake: v.optional(v.boolean()),
  }).index("by_case", ["caseId"]),

  // Lo que sale del flujo interno: especialistas, estudios externos, cremación...
  externals: defineTable({
    caseId: v.id("cases"),
    category: externalCategory,
    service: v.string(), // qué se pidió
    provider: v.optional(v.string()), // a quién
    reason: v.string(),
    requestedBy: v.id("users"),
    status: externalStatus,
    result: v.optional(v.string()),
    resultAt: v.optional(v.number()),
    comments: v.optional(v.string()),
  }).index("by_case", ["caseId"]),

  surgeries: defineTable({
    caseId: v.id("cases"),
    procedure: v.string(),
    scheduledFor: v.optional(v.string()), // fecha y hora acordadas, texto libre
    notes: v.optional(v.string()),
    status: v.union(
      v.literal("propuesta"),
      v.literal("programada"),
      v.literal("en_curso"),
      v.literal("realizada"),
      v.literal("cancelada"),
    ),
    surgeonId: v.optional(v.id("users")),
    requestedBy: v.id("users"),
    // Servicio que pide la autorización del propietario.
    serviceId: v.optional(v.id("services")),
    result: v.optional(v.string()),
  }).index("by_case", ["caseId"]),

  prescriptions: defineTable({
    caseId: v.id("cases"),
    authorId: v.id("users"),
    items: v.array(
      v.object({
        medication: v.string(),
        dose: v.string(),
        frequency: v.string(),
        duration: v.string(),
        route: v.optional(v.string()),
      }),
    ),
    indications: v.optional(v.string()),
  }).index("by_case", ["caseId"]),

  // Reportes del médico; el manager los revisa antes de compartirlos.
  reports: defineTable({
    caseId: v.id("cases"),
    type: reportType,
    body: v.string(),
    authorId: v.id("users"),
    studyId: v.optional(v.id("studies")),
    status: reviewStatus,
    // Lo que el manager le manda al propietario (lo envía él, no el sistema).
    ownerMessage: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    sentBy: v.optional(v.id("users")),
    submittedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    reviewNote: v.optional(v.string()),
  })
    .index("by_case", ["caseId"])
    .index("by_status", ["status"]),

  // Videos, fotos y PDF. Pueden ir sueltos en el caso o dentro de un estudio,
  // interconsulta o reporte.
  media: defineTable({
    caseId: v.id("cases"),
    studyId: v.optional(v.id("studies")),
    externalId: v.optional(v.id("externals")),
    reportId: v.optional(v.id("reports")),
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
    kind: v.optional(eventKind),
  }).index("by_case", ["caseId"]),

  hospitalNotes: defineTable({
    caseId: v.id("cases"),
    kind: hospitalNoteKind,
    text: v.string(),
    authorId: v.id("users"),
  }).index("by_case", ["caseId"]),

  // Acciones administrativas (usuarios, roles) para la auditoría.
  adminEvents: defineTable({
    userId: v.id("users"),
    action: v.string(),
    targetUserId: v.optional(v.id("users")),
  }),

  notifications: defineTable({
    userId: v.id("users"),
    caseId: v.optional(v.id("cases")),
    text: v.string(),
    read: v.boolean(),
  }).index("by_user_read", ["userId", "read"]),

  counters: defineTable({
    name: v.string(),
    value: v.number(),
    year: v.optional(v.number()),
  }).index("by_name", ["name"]),
});
