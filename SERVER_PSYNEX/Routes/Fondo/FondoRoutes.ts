// cambio: ARCHIVO NUEVO — fondo solidario (RF-158 a RF-162), solo administrador
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { FondoController } from "../../Controller/Fondo/FondoController.ts";

const router = new Router();
const soloAdmin = [requireAuth, requiereRol("Admin")] as const;

router.get("/api/admin/fondo", ...soloAdmin, FondoController.panel);
router.put("/api/admin/fondo/configuracion", ...soloAdmin, FondoController.configurar);
router.post("/api/admin/fondo/cubrir/:citaId", ...soloAdmin, FondoController.cubrir);

export default router;
