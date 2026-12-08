// =====================================================================
// cambio: ARCHIVO NUEVO — fondo solidario (solo administrador)
//   GET   /api/admin/fondo                -> saldo, configuración, movimientos y citas por cubrir
//   PUT   /api/admin/fondo/configuracion  -> { porcentaje, valorSesion }
//   POST  /api/admin/fondo/cubrir/:citaId -> cubrir una sesión voluntaria
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { z } from "../../Dependencies/dependencias.ts";
import { FondoModel } from "../../Model/Fondo/FondoModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const configSchema = z.object({
  porcentaje: z.coerce.number().min(0, "Mínimo 0 %").max(100, "Máximo 100 %"),
  valorSesion: z.coerce.number().int().min(1000, "El valor por sesión debe ser mínimo $1.000").max(5_000_000),
});

export const FondoController = {
  async panel(ctx: Context) {
    try {
      ctx.response.body = { ok: true, fondo: await FondoModel.panel() };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo cargar el fondo. ¿Ya creaste la tabla fondosolidario?");
    }
  },

  async configurar(ctx: Context) {
    const v = configSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      await FondoModel.guardarConfig(v.data.porcentaje, v.data.valorSesion);
      ctx.response.body = { ok: true };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo guardar la configuración");
    }
  },

  async cubrir(ctx: RouterContext<string>) {
    const id = ctx.params.citaId ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Cita no encontrada");
    try {
      const r = await FondoModel.cubrirCita(id);
      if ("error" in r) return responderError(ctx, r.status, r.error);
      ctx.response.body = r;
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo cubrir la sesión");
    }
  },
};
