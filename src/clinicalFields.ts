export const HISTORY_FIELDS = [
  ["inicio", "¿Desde cuándo y cómo empezó?"],
  ["alimentacion", "Alimentación"],
  ["apetitoAgua", "Apetito y consumo de agua"],
  ["digestivo", "Vómito, diarrea, heces"],
  ["urinario", "Orina"],
  ["vacunas", "Vacunas"],
  ["desparasitacion", "Desparasitación"],
  ["medicamentos", "Medicamentos actuales"],
  ["antecedentes", "Enfermedades previas y cirugías"],
  ["alergias", "Alergias"],
  ["ambiente", "Ambiente (dentro/fuera, otros animales, viajes)"],
  ["reproductivo", "Reproductivo (esterilizado, último celo)"],
] as const;

export const EXAM_FIELDS = [
  ["peso", "Peso (kg)", "short"],
  ["temperatura", "Temperatura (°C)", "short"],
  ["frecuenciaCardiaca", "Frecuencia cardiaca (lpm)", "short"],
  ["frecuenciaRespiratoria", "Frecuencia respiratoria (rpm)", "short"],
  ["mucosas", "Mucosas", "short"],
  ["tllc", "TLLC (seg)", "short"],
  ["hidratacion", "Hidratación", "short"],
  ["condicionCorporal", "Condición corporal", "short"],
  ["ganglios", "Ganglios linfáticos", "short"],
  ["actitud", "Actitud / estado mental", "short"],
  ["hallazgos", "Hallazgos", "long"],
  ["diagnostico", "Diagnóstico presuntivo", "long"],
  ["plan", "Plan / tratamiento", "long"],
] as const;

export const REPORT_LABEL = {
  borrador: "Reporte en borrador",
  en_revision: "Reporte en revisión de gerencia",
  aprobado: "Reporte aprobado",
} as const;
