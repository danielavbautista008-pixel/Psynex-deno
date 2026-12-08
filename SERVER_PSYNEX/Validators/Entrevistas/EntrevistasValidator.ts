// =====================================================================
// cambio: ARCHIVO NUEVO — validaciones de las ENTREVISTAS
// (empresa -> psicólogo) y de la CALIFICACIÓN que da la empresa.
// =====================================================================
import { z } from "../../Dependencies/dependencias.ts";

export const agendarEntrevistaSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha de la entrevista"),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elige la hora de la entrevista"),
  duracionMinutos: z.coerce.number().int()
    .min(15, "La entrevista debe durar mínimo 15 minutos")
    .max(120, "La entrevista puede durar máximo 2 horas"),
  modalidad: z.enum(["Virtual", "Presencial"], { message: "Elige si la entrevista es virtual o presencial" }),
  lugar: z.string().trim().max(200, "La dirección puede tener máximo 200 caracteres").optional().default(""),
  mensaje: z.string().trim().max(500, "El mensaje puede tener máximo 500 caracteres").optional().default(""),
}).refine((d) => d.modalidad === "Virtual" || d.lugar.length >= 5, {
  message: "Escribe la dirección de la entrevista presencial",
  path: ["lugar"],
});
export type AgendarEntrevistaInput = z.infer<typeof agendarEntrevistaSchema>;

export const calificarEntrevistaSchema = z.object({
  puntaje: z.coerce.number().int().min(1, "Elige de 1 a 5 estrellas").max(5, "Elige de 1 a 5 estrellas"),
  comentario: z.string().trim().max(500, "El comentario puede tener máximo 500 caracteres").optional().default(""),
});
export type CalificarEntrevistaInput = z.infer<typeof calificarEntrevistaSchema>;

// cambio: notas privadas de la empresa (entrevistador) sobre la entrevista
export const notasEntrevistaSchema = z.object({
  notas: z.string().max(5000, "Las notas pueden tener máximo 5000 caracteres"),
});

export const cancelarEntrevistaSchema = z.object({
  motivo: z.string().trim().max(300, "El motivo puede tener máximo 300 caracteres").optional().default(""),
});
