// cambio: ARCHIVO NUEVO — cambiar contraseña y desactivar cuenta (cualquier rol con sesión)
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { CuentaController } from "../../Controller/Cuenta/CuentaController.ts";

const router = new Router();

router.put("/api/cuenta/password", requireAuth, CuentaController.cambiarPassword);
router.post("/api/cuenta/desactivar", requireAuth, CuentaController.desactivar);
// verificar el correo
router.get("/api/cuenta/estado", requireAuth, CuentaController.estado);
router.post("/api/cuenta/reenviar-verificacion", requireAuth, CuentaController.reenviarVerificacion);
router.post("/api/auth/verificar-correo", CuentaController.verificarCorreo); // público (enlace del correo)

export default router;
