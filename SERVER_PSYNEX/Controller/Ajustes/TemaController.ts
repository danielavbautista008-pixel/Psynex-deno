// =====================================================================
// cambio: ARCHIVO NUEVO — tema del usuario (cualquier rol con sesión)
//   GET /api/ajustes/tema   -> { color, oscuro }
//   PUT /api/ajustes/tema   -> { color?, oscuro? }
// =====================================================================
import type { Context } from "../../Dependencies/dependencias.ts";
import { z } from "../../Dependencies/dependencias.ts";
import { TemaModel } from "../../Model/Ajustes/TemaModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const temaSchema = z.object({
  color: z.string().regex(/^[a-z-]{2,30}$/, "Color no válido").optional(),
  oscuro: z.boolean().optional(),
});

const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? "");

export const TemaController = {
  async obtener(ctx: Context) {
    try {
      ctx.response.body = { ok: true, tema: await TemaModel.obtener(usuarioDe(ctx)) };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo cargar el tema");
    }
  },

  async guardar(ctx: Context) {
    const v = temaSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      await TemaModel.guardar(usuarioDe(ctx), v.data);
      ctx.response.body = { ok: true };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo guardar el tema");
    }
  },
};
