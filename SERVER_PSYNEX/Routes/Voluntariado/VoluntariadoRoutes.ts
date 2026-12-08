// cambio: ARCHIVO NUEVO — citas voluntarias (solo psicólogo)
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { VoluntariadoController } from "../../Controller/Voluntariado/VoluntariadoController.ts";

const router = new Router();
const soloPsicologo = [requireAuth, requiereRol("Psicologo")] as const;

router.get("/api/psicologo/voluntariado", ...soloPsicologo, VoluntariadoController.ver);
router.put("/api/psicologo/voluntariado", ...soloPsicologo, VoluntariadoController.guardar);
router.post("/api/psicologo/citas/:id/voluntaria", ...soloPsicologo, VoluntariadoController.hacerVoluntaria);

export default router;
