// cambio: ARCHIVO NUEVO — reagendar una cita (RF-076)
import { z } from "../../Dependencies/dependencias.ts";

export const reagendarSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la nueva fecha"),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elige la nueva hora"),
  motivo: z.string().trim().max(300, "El motivo puede tener máximo 300 caracteres").optional().default(""),
});
export type ReagendarInput = z.infer<typeof reagendarSchema>;
