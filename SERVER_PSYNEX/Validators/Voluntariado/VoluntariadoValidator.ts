// cambio: ARCHIVO NUEVO — cuántas citas voluntarias al mes ofrece el psicólogo
import { z } from "../../Dependencies/dependencias.ts";

export const voluntariadoSchema = z.object({
  citasMes: z.coerce.number().int("Debe ser un número entero").min(0, "Mínimo 0").max(20, "Máximo 20 citas al mes"),
});
