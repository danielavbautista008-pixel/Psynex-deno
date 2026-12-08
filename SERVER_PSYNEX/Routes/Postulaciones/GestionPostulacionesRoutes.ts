// =====================================================================
// cambio: ARCHIVO NUEVO — eliminar (empresa) y retirar (psicólogo)
// postulaciones, revisando siempre que sean suyas.
// =====================================================================
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { GestionPostulacionesController } from "../../Controller/Postulaciones/GestionPostulacionesController.ts";

const router = new Router();

router.delete("/api/empresa/postulaciones/:id", requireAuth, requiereRol("Empresa"), GestionPostulacionesController.eliminarEmpresa);
router.delete("/api/psicologo/postulaciones/:id", requireAuth, requiereRol("Psicologo"), GestionPostulacionesController.retirarPsicologo);

export default router;
