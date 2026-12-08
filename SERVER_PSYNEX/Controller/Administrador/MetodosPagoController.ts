import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import {
  actualizarMetodoPagoSchema,
  crearMetodoPagoSchema,
} from "../../Validators/Administrador/MetodosPagoValidator.ts";
import { MetodosPagoModel } from "../../Model/Administrador/MetodosPagoModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";
import { METODOS_WOMPI, entornoWompi, metodosActivosEnWompi, modoPago } from "../../Helpers/Wompi.ts"; // cambio

export const MetodosPagoController = {
  // cambio: GET /api/admin/metodos-pago/resumen
  // Métodos de Psynex + cuáles están activos en Wompi + dinero recibido por cada uno.
  async resumen(ctx: Context) {
    try {
      const [metodos, enWompi, dinero] = await Promise.all([
        MetodosPagoModel.listar(),
        metodosActivosEnWompi(),
        MetodosPagoModel.dineroPorMetodo(),
      ]);
      const codigoDe = (nombre: string) =>
        Object.entries(METODOS_WOMPI).find(([, v]) => v.toLowerCase() === nombre.toLowerCase())?.[0] ?? null;
      ctx.response.body = {
        ok: true,
        wompi: {
          modo: modoPago(),             // "wompi" o "manual"
          entorno: entornoWompi(),      // "pruebas" o "produccion"
          conectado: enWompi !== null,  // se pudo consultar a Wompi
          activos: enWompi ?? [],       // códigos activos en la cuenta de Wompi
          sinCrear: (enWompi ?? []).filter((c) => METODOS_WOMPI[c] &&
            !(metodos as Record<string, unknown>[]).some((m) => String(m.Nombre).toLowerCase() === METODOS_WOMPI[c].toLowerCase())),
        },
        metodos: (metodos as Record<string, unknown>[]).map((m) => {
          const codigo = codigoDe(String(m.Nombre));
          return {
            ...m,
            CodigoWompi: codigo,
            EnWompi: codigo ? (enWompi ?? []).includes(codigo) : false,
            dinero: dinero.porMetodo[String(m.MetodoPagoId)] ?? null,
          };
        }),
        manual: dinero.manual,
        sinIdentificar: dinero.sinIdentificar,
      };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al consultar los métodos de pago");
    }
  },

  // cambio: POST /api/admin/metodos-pago/sincronizar -> trae de Wompi los métodos activos
  async sincronizar(ctx: Context) {
    try {
      const enWompi = await metodosActivosEnWompi();
      if (enWompi === null) return responderError(ctx, 502, "No se pudo consultar a Wompi. Revisa las llaves y la conexión a internet.");
      const creados = await MetodosPagoModel.sincronizarConWompi(enWompi);
      ctx.response.body = { ok: true, creados };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al sincronizar con Wompi");
    }
  },

  // GET /api/admin/metodos-pago
  async listar(ctx: Context) {
    try {
      const metodos = await MetodosPagoModel.listar();
      ctx.response.body = { ok: true, metodos };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al listar métodos de pago");
    }
  },

  // POST /api/admin/metodos-pago  { nombre, descripcion?, estadoActivo? }
  async crear(ctx: Context) {
    const v = crearMetodoPagoSchema.safeParse(await leerBody(ctx));
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const r = await MetodosPagoModel.crear(v.data);
      if ("error" in r) return responderError(ctx, r.status, r.error);
      ctx.response.status = 201;
      ctx.response.body = { ok: true, metodoPagoId: r.id, mensaje: "Método de pago agregado" };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al crear método de pago");
    }
  },

  // PATCH /api/admin/metodos-pago/:id  { nombre?, descripcion?, estadoActivo? }
  async actualizar(ctx: RouterContext<string>) {
    const id = ctx.params.id;
    if (!id) return responderError(ctx, 400, "Falta id");
    const v = actualizarMetodoPagoSchema.safeParse(await leerBody(ctx));
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const r = await MetodosPagoModel.actualizar(id, v.data);
      if ("error" in r) return responderError(ctx, r.status, r.error);
      ctx.response.body = { ok: true, mensaje: "Método de pago actualizado" };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al actualizar");
    }
  },

  // DELETE /api/admin/metodos-pago/:id  -> se desactiva, no se borra
  async eliminar(ctx: RouterContext<string>) {
    const id = ctx.params.id;
    if (!id) return responderError(ctx, 400, "Falta id");
    try {
      const r = await MetodosPagoModel.eliminar(id);
      if ("error" in r) return responderError(ctx, r.status, r.error);
      ctx.response.body = { ok: true, mensaje: "Método desactivado" };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al desactivar");
    }
  },
};
