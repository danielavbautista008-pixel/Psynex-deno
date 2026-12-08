// cambio: ARCHIVO NUEVO — moderar reseñas (solo administrador)
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { ResenasController } from "../../Controller/Administrador/ResenasController.ts";

const router = new Router();
const soloAdmin = [requireAuth, requiereRol("Admin")] as const;

router.get("/api/admin/resenas", ...soloAdmin, ResenasController.listar);
router.patch("/api/admin/resenas/:id", ...soloAdmin, ResenasController.cambiar);

export default router;
