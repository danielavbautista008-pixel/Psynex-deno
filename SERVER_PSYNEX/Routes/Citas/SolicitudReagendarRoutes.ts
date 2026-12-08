// cambio: ARCHIVO NUEVO — el paciente pide cambiar la fecha; el psicólogo responde
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { SolicitudReagendarController } from "../../Controller/Citas/SolicitudReagendarController.ts";

const router = new Router();
const soloPaciente = [requireAuth, requiereRol("Paciente")] as const;
const soloPsicologo = [requireAuth, requiereRol("Psicologo")] as const;

router.get("/api/paciente/citas/:id/horarios", ...soloPaciente, SolicitudReagendarController.horarios);
router.post("/api/paciente/citas/:id/pedir-cambio", ...soloPaciente, SolicitudReagendarController.solicitar);
router.patch("/api/psicologo/solicitudes-cambio/:id", ...soloPsicologo, SolicitudReagendarController.responder);

export default router;
