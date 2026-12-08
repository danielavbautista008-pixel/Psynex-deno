// =====================================================================
// cambio: ARCHIVO NUEVO — citas solidarias
//  Paciente:
//   GET  /api/paciente/solidaria                 -> mi última solicitud
//   POST /api/paciente/solidaria                 -> { motivo, modalidad, consentimiento: true }
//  Administrador:
//   GET  /api/admin/solidarias                   -> pendientes + psicólogos voluntarios con cupo
//   GET  /api/admin/solidarias/psicologos/:id/horarios
//   POST /api/admin/solidarias/:id/asignar       -> { psicologoId, fecha, hora }
//   POST /api/admin/solidarias/:id/rechazar      -> { respuesta }
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { z } from "../../Dependencies/dependencias.ts";
import { SolidariaModel } from "../../Model/Solidaria/SolidariaModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? "");
const esError = (r: unknown): r is { error: string; status: number } => typeof r === "object" && r !== null && "error" in r;

const pedirSchema = z.object({
  motivo: z.string().trim().min(10, "Cuéntanos un poco más (mínimo 10 caracteres)").max(500),
  modalidad: z.enum(["Virtual", "Presencial"], { message: "Elige la modalidad" }),
  consentimiento: z.literal(true, { message: "Debes aceptar el consentimiento informado" }),
});
const asignarSchema = z.object({
  psicologoId: z.string().regex(UUID, "Elige un psicólogo"),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha"),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elige la hora"),
});
const otorgarSchema = z.object({
  pacienteUsuarioId: z.string().regex(UUID, "Paciente no válido"),
  motivo: z.string().trim().min(3, "Escribe el motivo").max(300),
  solicitudId: z.string().regex(UUID).optional(),
});
const rechazarSchema = z.object({ respuesta: z.string().trim().min(5, "Escribe una respuesta para el paciente").max(300) });

const manejar = async (ctx: Context, fn: () => Promise<unknown>, msg: string) => {
  try {
    const r = await fn();
    if (esError(r)) return responderError(ctx, r.status, r.error);
    ctx.response.body = { ok: true, ...(typeof r === "object" && r ? r : { datos: r }) };
  } catch (e) {
    console.error(e);
    responderError(ctx, 500, `${msg}. ¿Ya ejecutaste el SQL de citas solidarias?`);
  }
};

export const SolidariaController = {
  miSolicitud: (ctx: Context) =>
    manejar(ctx, async () => ({
      solicitud: await SolidariaModel.miSolicitud(usuarioDe(ctx)),
      bonos: await SolidariaModel.bonosDisponibles(usuarioDe(ctx)), // cambio: citas gratis
    }), "No se pudo cargar tu solicitud"),

  // cambio: citas gratis
  panelBonos: (ctx: Context) =>
    manejar(ctx, async () => ({
      pendientes: await SolidariaModel.pendientes(),
      candidatos: await SolidariaModel.candidatos(),
      entregados: await SolidariaModel.bonosEntregados(),
    }), "No se pudieron cargar las citas gratis"),

  async otorgar(ctx: Context) {
    const v = otorgarSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await manejar(ctx, () => SolidariaModel.otorgar(usuarioDe(ctx), v.data), "No se pudo dar la cita gratis");
  },

  async usarBono(ctx: RouterContext<string>) {
    const id = ctx.params.citaId ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Cita no encontrada");
    await manejar(ctx, () => SolidariaModel.usarBono(usuarioDe(ctx), id), "No se pudo usar tu cita gratis");
  },

  async pedir(ctx: Context) {
    const v = pedirSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await manejar(ctx, () => SolidariaModel.pedir(usuarioDe(ctx), v.data), "No se pudo enviar la solicitud");
  },

  panel: (ctx: Context) =>
    manejar(ctx, async () => ({ pendientes: await SolidariaModel.pendientes(), voluntarios: await SolidariaModel.voluntarios() }), "No se pudieron cargar las solicitudes"),

  async horarios(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    await manejar(ctx, async () => ({ dias: await SolidariaModel.horarios(id) }), "No se pudieron cargar los horarios");
  },

  async asignar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Solicitud no encontrada");
    const v = asignarSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await manejar(ctx, () => SolidariaModel.asignar(id, v.data), "No se pudo asignar la cita");
  },

  async rechazar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Solicitud no encontrada");
    const v = rechazarSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await manejar(ctx, () => SolidariaModel.rechazar(id, v.data.respuesta), "No se pudo rechazar la solicitud");
  },
};
