// =====================================================================
// cambio: ARCHIVO NUEVO — eliminar / retirar postulaciones
//   DELETE /api/empresa/postulaciones/:id     (empresa, solo de sus ofertas)
//   DELETE /api/psicologo/postulaciones/:id   (psicólogo, solo la suya)
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { GestionPostulacionesModel } from "../../Model/Postulaciones/GestionPostulacionesModel.ts";
import { responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? "");

async function ejecutar(ctx: RouterContext<string>, accion: (usuario: string, id: string) => Promise<unknown>, mensajeError: string) {
  const id = ctx.params.id ?? "";
  if (!UUID.test(id)) return responderError(ctx, 404, "Postulación no encontrada");
  try {
    const r = await accion(usuarioDe(ctx), id) as { error?: string; status?: number };
    if (r && typeof r === "object" && "error" in r && r.error) return responderError(ctx, r.status ?? 400, r.error);
    ctx.response.body = { ok: true };
  } catch (e) {
    console.error(e);
    responderError(ctx, 500, mensajeError);
  }
}

export const GestionPostulacionesController = {
  async eliminarEmpresa(ctx: RouterContext<string>) {
    await ejecutar(ctx, GestionPostulacionesModel.eliminarEmpresa, "No se pudo eliminar la postulación");
  },
  async retirarPsicologo(ctx: RouterContext<string>) {
    await ejecutar(ctx, GestionPostulacionesModel.retirarPsicologo, "No se pudo retirar la postulación");
  },
};
