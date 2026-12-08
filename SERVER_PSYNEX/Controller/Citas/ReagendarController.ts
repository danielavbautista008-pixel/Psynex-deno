// =====================================================================
// cambio: ARCHIVO NUEVO — reagendar cita (psicólogo)
//   GET   /api/psicologo/citas/:id/horarios   -> horarios libres (30 días)
//   PATCH /api/psicologo/citas/:id/reagendar  -> { fecha, hora, motivo? }
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { ReagendarModel } from "../../Model/Citas/ReagendarModel.ts";
import { reagendarSchema } from "../../Validators/Citas/ReagendarValidator.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? "");
const esError = (r: unknown): r is { error: string; status: number } =>
  typeof r === "object" && r !== null && "error" in r;

export const ReagendarController = {
  async horarios(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Cita no encontrada");
    try {
      const r = await ReagendarModel.horarios(usuarioDe(ctx), id);
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.body = { ok: true, ...r };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudieron cargar los horarios");
    }
  },

  async reagendar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Cita no encontrada");
    const v = reagendarSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const r = await ReagendarModel.reagendar(usuarioDe(ctx), id, v.data);
      if (esError(r)) return responderError(ctx, r.status, r.error);
      ctx.response.body = { ok: true };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo reagendar la cita");
    }
  },
};
