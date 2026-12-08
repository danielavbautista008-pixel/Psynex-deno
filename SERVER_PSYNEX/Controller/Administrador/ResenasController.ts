// =====================================================================
// cambio: ARCHIVO NUEVO — moderar reseñas (solo administrador)
//   GET   /api/admin/resenas        -> comentarios de los pacientes
//   PATCH /api/admin/resenas/:id    -> { oculta: boolean }
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { z } from "../../Dependencies/dependencias.ts";
import { ResenasModel } from "../../Model/Administrador/ResenasModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const schema = z.object({ oculta: z.boolean({ message: "Indica si se oculta o se muestra" }) });

export const ResenasController = {
  async listar(ctx: Context) {
    try {
      ctx.response.body = { ok: true, resenas: await ResenasModel.listar() };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudieron cargar las reseñas. ¿Ya ejecutaste mejoras_psynex.sql?");
    }
  },

  async cambiar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Reseña no encontrada");
    const v = schema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      if (!(await ResenasModel.cambiar(id, v.data.oculta))) return responderError(ctx, 404, "Reseña no encontrada");
      ctx.response.body = { ok: true };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo actualizar la reseña");
    }
  },
};
