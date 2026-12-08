// cambio: ARCHIVO NUEVO — color y modo oscuro del usuario (RF-033, RF-034)
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { TemaController } from "../../Controller/Ajustes/TemaController.ts";

const router = new Router();
router.get("/api/ajustes/tema", requireAuth, TemaController.obtener);
router.put("/api/ajustes/tema", requireAuth, TemaController.guardar);

export default router;
