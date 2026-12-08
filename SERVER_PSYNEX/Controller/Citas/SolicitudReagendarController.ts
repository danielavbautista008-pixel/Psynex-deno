// =====================================================================
// cambio: ARCHIVO NUEVO — el paciente pide cambiar la fecha de su cita
//   GET   /api/paciente/citas/:id/horarios        -> horarios libres del psicólogo
//   POST  /api/paciente/citas/:id/pedir-cambio    -> { fecha, hora, motivo? }
//   PATCH /api/psicologo/solicitudes-cambio/:id   -> { aceptar: boolean }
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { z } from "../../Dependencies/dependencias.ts";
import { SolicitudReagendarModel } from "../../Model/Citas/SolicitudReagendarModel.ts";
import { reagendarSchema } from "../../Validators/Citas/ReagendarValidator.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? "");
const esError = (r: unknown): r is { error: string; status: number } =>
  typeof r === "object" && r !== null && "error" in r;
const respuestaSchema = z.object({ aceptar: z.boolean({ message: "Indica si aceptas o rechazas" }) });

export const SolicitudReagendarController = {
  async horarios(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Cita no encontrada");
    try {
      const r = await SolicitudReagendarModel.horarios(usuarioDe(ctx), id);
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.body = { ok: true, ...r };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudieron cargar los horarios");
    }
  },

  async solicitar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Cita no encontrada");
    const v = reagendarSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const r = await SolicitudReagendarModel.solicitar(usuarioDe(ctx), id, v.data);
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.status = 201;
      ctx.response.body = r;
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo enviar la solicitud. ¿Ya ejecutaste mejoras_psynex.sql?");
    }
  },

  async responder(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Solicitud no encontrada");
    const v = respuestaSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const r = await SolicitudReagendarModel.responder(usuarioDe(ctx), id, v.data.aceptar);
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.body = r;
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo responder la solicitud");
    }
  },
};
