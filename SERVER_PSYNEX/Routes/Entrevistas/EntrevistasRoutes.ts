// =====================================================================
// cambio: ARCHIVO NUEVO — rutas de ENTREVISTAS (empresa <-> psicólogo)
// y de la calificación que da la empresa.
// =====================================================================
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { EntrevistasController } from "../../Controller/Entrevistas/EntrevistasController.ts";

const router = new Router();
const soloEmpresa = [requireAuth, requiereRol("Empresa")] as const;
const soloPsicologo = [requireAuth, requiereRol("Psicologo")] as const;

// Empresa
router.get("/api/empresa/entrevistas", ...soloEmpresa, EntrevistasController.listarEmpresa);
router.post("/api/empresa/postulaciones/:id/entrevista", ...soloEmpresa, EntrevistasController.agendar);
router.patch("/api/empresa/entrevistas/:id/realizada", ...soloEmpresa, EntrevistasController.realizada);
router.patch("/api/empresa/entrevistas/:id/cancelar", ...soloEmpresa, EntrevistasController.cancelarEmpresa);
router.post("/api/empresa/entrevistas/:id/calificacion", ...soloEmpresa, EntrevistasController.calificar);
router.put("/api/empresa/entrevistas/:id/notas", ...soloEmpresa, EntrevistasController.guardarNotas);

// Psicólogo
router.get("/api/psicologo/entrevistas", ...soloPsicologo, EntrevistasController.listarPsicologo);
router.patch("/api/psicologo/entrevistas/:id/cancelar", ...soloPsicologo, EntrevistasController.cancelarPsicologo);

export default router;
