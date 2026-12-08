// =====================================================================
// cambio: ARCHIVO NUEVO — ENTREVISTAS de empresa a psicólogo
//
// EMPRESA
//   GET   /api/empresa/entrevistas                      -> mis entrevistas
//   POST  /api/empresa/postulaciones/:id/entrevista     -> agendar (postulante Aceptado)
//   PATCH /api/empresa/entrevistas/:id/realizada        -> marcar realizada
//   PATCH /api/empresa/entrevistas/:id/cancelar         -> cancelar
//   POST  /api/empresa/entrevistas/:id/calificacion     -> calificar al psicólogo
//   PUT   /api/empresa/entrevistas/:id/notas            -> notas privadas del entrevistador
// PSICÓLOGO
//   GET   /api/psicologo/entrevistas                    -> mis entrevistas + opiniones
//   PATCH /api/psicologo/entrevistas/:id/cancelar       -> cancelar
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { EntrevistasModel } from "../../Model/Entrevistas/EntrevistasModel.ts";
import {
  agendarEntrevistaSchema,
  calificarEntrevistaSchema,
  cancelarEntrevistaSchema,
  notasEntrevistaSchema,
} from "../../Validators/Entrevistas/EntrevistasValidator.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? "");
const esError = (r: unknown): r is { error: string; status: number } =>
  typeof r === "object" && r !== null && "error" in r;

async function responder(ctx: Context, mensajeError: string, accion: () => Promise<unknown>, clave?: string) {
  try {
    const r = await accion();
    if (esError(r)) return responderError(ctx, r.status, r.error);
    ctx.response.body = clave ? { ok: true, [clave]: r } : { ok: true, ...(r as object) };
  } catch (e) {
    console.error(e);
    responderError(ctx, 500, mensajeError);
  }
}

export const EntrevistasController = {
  async listarEmpresa(ctx: Context) {
    await responder(ctx, "Error al cargar las entrevistas",
      () => EntrevistasModel.listarEmpresa(usuarioDe(ctx)), "entrevistas");
  },

  async agendar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Postulación no encontrada");
    const v = agendarEntrevistaSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await responder(ctx, "No se pudo agendar la entrevista",
      () => EntrevistasModel.agendar(usuarioDe(ctx), id, v.data));
  },

  async realizada(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Entrevista no encontrada");
    await responder(ctx, "No se pudo actualizar la entrevista",
      () => EntrevistasModel.realizada(usuarioDe(ctx), id));
  },

  async cancelarEmpresa(ctx: RouterContext<string>) {
    await cancelar(ctx, "Empresa");
  },

  async cancelarPsicologo(ctx: RouterContext<string>) {
    await cancelar(ctx, "Psicologo");
  },

  async calificar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Entrevista no encontrada");
    const v = calificarEntrevistaSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await responder(ctx, "No se pudo guardar la calificación",
      () => EntrevistasModel.calificar(usuarioDe(ctx), id, v.data));
  },

  async guardarNotas(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "Entrevista no encontrada");
    const v = notasEntrevistaSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await responder(ctx, "No se pudieron guardar las notas",
      () => EntrevistasModel.guardarNotas(usuarioDe(ctx), id, v.data.notas));
  },

  async listarPsicologo(ctx: Context) {
    await responder(ctx, "Error al cargar tus entrevistas",
      () => EntrevistasModel.listarPsicologo(usuarioDe(ctx)));
  },
};

async function cancelar(ctx: RouterContext<string>, rol: "Empresa" | "Psicologo") {
  const id = ctx.params.id ?? "";
  if (!UUID.test(id)) return responderError(ctx, 404, "Entrevista no encontrada");
  const v = cancelarEntrevistaSchema.safeParse((await leerBody(ctx)) ?? {});
  if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
  await responder(ctx, "No se pudo cancelar la entrevista",
    () => EntrevistasModel.cancelar(usuarioDe(ctx), rol, id, v.data.motivo));
}
