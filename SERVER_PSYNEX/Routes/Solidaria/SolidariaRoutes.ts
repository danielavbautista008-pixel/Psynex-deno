// cambio: ARCHIVO NUEVO — citas solidarias (paciente pide, administrador asigna)
import { Router } from "../../Dependencies/dependencias.ts";
import { requireAuth } from "../../Middlewares/RequireAuth.ts";
import { requiereRol } from "../../Middlewares/RequiereRol.ts";
import { SolidariaController } from "../../Controller/Solidaria/SolidariaController.ts";

const router = new Router();
const soloPaciente = [requireAuth, requiereRol("Paciente")] as const;
const soloAdmin = [requireAuth, requiereRol("Admin")] as const;

router.get("/api/paciente/solidaria", ...soloPaciente, SolidariaController.miSolicitud);
router.post("/api/paciente/solidaria", ...soloPaciente, SolidariaController.pedir);

// cambio: CITAS GRATIS — Psynex le da la cita al paciente y él escoge el psicólogo
router.get("/api/admin/solidarias", ...soloAdmin, SolidariaController.panelBonos);
router.post("/api/admin/solidarias/otorgar", ...soloAdmin, SolidariaController.otorgar);
router.post("/api/admin/solidarias/:id/rechazar", ...soloAdmin, SolidariaController.rechazar);
router.post("/api/pagos/cita/:citaId/usar-cita-gratis", ...soloPaciente, SolidariaController.usarBono);

// (versión anterior: el admin elegía psicólogo y horario — ya no se usa)
// router.get("/api/admin/solidarias", ...soloAdmin, SolidariaController.panel);
// router.get("/api/admin/solidarias/psicologos/:id/horarios", ...soloAdmin, SolidariaController.horarios);
// router.post("/api/admin/solidarias/:id/asignar", ...soloAdmin, SolidariaController.asignar);

export default router;
