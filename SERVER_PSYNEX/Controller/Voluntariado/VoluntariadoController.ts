// =====================================================================
// cambio: ARCHIVO NUEVO — citas voluntarias (psicólogo)
//   GET  /api/psicologo/voluntariado               -> { citasMes, usadasMes }
//   PUT  /api/psicologo/voluntariado               -> { citasMes }  (0 a 20)
//   POST /api/psicologo/citas/:id/voluntaria       -> regalar esa cita
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { VoluntariadoModel } from "../../Model/Voluntariado/VoluntariadoModel.ts";
import { voluntariadoSchema } from "../../Validators/Voluntariado/VoluntariadoValidator.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? ctx.state.usuarioId ?? "");
const esError = (r: unknown): r is { error: string; status: number } =>
  typeof r === "object" && r !== null && "error" in r;

export const VoluntariadoController = {
  async ver(ctx: Context) {
    try {
      const r = await VoluntariadoModel.ver(usuarioDe(ctx));
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.body = { ok: true, ...r };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo cargar tu voluntariado. ¿Ya ejecutaste mejoras_psynex.sql?");
    }
  },

  async guardar(ctx: Context) {
    const v = voluntariadoSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const r = await VoluntariadoModel.guardar(usuarioDe(ctx), v.data.citasMes);
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.body = r;
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo guardar");
    }
  },

  async hacerVoluntaria(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Cita no encontrada");
    try {
      const r = await VoluntariadoModel.hacerVoluntaria(usuarioDe(ctx), id);
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.body = r;
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo hacer voluntaria la cita");
    }
  },
};
