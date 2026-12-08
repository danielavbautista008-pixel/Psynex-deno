// =====================================================================
// cambio: ARCHIVO NUEVO — PQRS
//   GET   /api/pqrs              -> mis PQRS (cualquier usuario con sesión)
//   POST  /api/pqrs              -> { tipo, asunto, descripcion }
//   GET   /api/admin/pqrs        -> todas (administrador)
//   PATCH /api/admin/pqrs/:id    -> { estado: EnRevision | Respondida, respuesta? }
// =====================================================================
import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { z } from "../../Dependencies/dependencias.ts";
import { PqrsModel, TIPOS_PQRS } from "../../Model/Pqrs/PqrsModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usuarioDe = (ctx: Context) => String(ctx.state.usuario?.id ?? "");
const esError = (r: unknown): r is { error: string; status: number } => typeof r === "object" && r !== null && "error" in r;

const crearSchema = z.object({
  tipo: z.enum(TIPOS_PQRS, { message: "Elige el tipo" }),
  asunto: z.string().trim().min(5, "El asunto debe tener mínimo 5 caracteres").max(150),
  descripcion: z.string().trim().min(15, "Cuéntanos un poco más (mínimo 15 caracteres)").max(2000),
});
const cambiarSchema = z.object({
  estado: z.enum(["EnRevision", "Respondida"]),
  respuesta: z.string().trim().max(2000).optional(),
});

const manejar = async (ctx: Context, fn: () => Promise<unknown>, msg: string) => {
  try {
    const r = await fn();
    if (esError(r)) return responderError(ctx, r.status, r.error);
    ctx.response.body = { ok: true, ...(r as object) };
  } catch (e) {
    console.error(e);
    responderError(ctx, 500, `${msg}. ¿Ya se creó la tabla pqrs?`);
  }
};

export const PqrsController = {
  mias: (ctx: Context) => manejar(ctx, async () => ({ pqrs: await PqrsModel.mias(usuarioDe(ctx)) }), "No se pudieron cargar tus PQRS"),

  async crear(ctx: Context) {
    const v = crearSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    ctx.response.status = 201;
    await manejar(ctx, () => PqrsModel.crear(usuarioDe(ctx), v.data), "No se pudo enviar la PQRS");
  },

  todas: (ctx: Context) => manejar(ctx, async () => ({ pqrs: await PqrsModel.todas() }), "No se pudieron cargar las PQRS"),

  async cambiar(ctx: RouterContext<string>) {
    const id = ctx.params.id ?? "";
    if (!UUID.test(id)) return responderError(ctx, 404, "PQRS no encontrada");
    const v = cambiarSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    await manejar(ctx, () => PqrsModel.cambiar(usuarioDe(ctx), id, v.data), "No se pudo actualizar la PQRS");
  },
};
