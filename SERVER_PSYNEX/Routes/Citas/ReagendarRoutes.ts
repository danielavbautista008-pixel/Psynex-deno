// cambio: ARCHIVO NUEVO — reagendar cita (solo el psicólogo de la cita)
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { ReagendarController } from "../../Controller/Citas/ReagendarController.ts";

const router = new Router();
const soloPsicologo = [requireAuth, requiereRol("Psicologo")] as const;

router.get("/api/psicologo/citas/:id/horarios", ...soloPsicologo, ReagendarController.horarios);
router.patch("/api/psicologo/citas/:id/reagendar", ...soloPsicologo, ReagendarController.reagendar);

export default router;
