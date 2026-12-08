// cambio: ARCHIVO NUEVO — PQRS (cualquier usuario envía; el administrador responde)
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { PqrsController } from "../../Controller/Pqrs/PqrsController.ts";

const router = new Router();
const soloAdmin = [requireAuth, requiereRol("Admin")] as const;

router.get("/api/pqrs", requireAuth, PqrsController.mias);
router.post("/api/pqrs", requireAuth, PqrsController.crear);
router.get("/api/admin/pqrs", ...soloAdmin, PqrsController.todas);
router.patch("/api/admin/pqrs/:id", ...soloAdmin, PqrsController.cambiar);

export default router;
