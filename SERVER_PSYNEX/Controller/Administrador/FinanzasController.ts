import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { transferirPagoSchema } from "../../Validators/Administrador/ConfiguracionValidator.ts";
import { leerBody, erroresZod, responderError } from "../../Helpers/Peticion.ts";
import { FinanzasModel } from "../../Model/Administrador/FinanzasModel.ts";
import { borrarArchivoSubido, guardarArchivo, leerArchivoSubido, mimeDeRuta, validarArchivo } from "../../Helpers/Archivos.ts"; // cambio
import { EmailService } from "../../Helpers/EmailService.ts"; // cambio

// cambio: entrega un comprobante guardado (imagen o PDF), sin exponer la ruta
export async function enviarComprobante(ctx: Context, ruta: string | null) {
  const bytes = ruta ? await leerArchivoSubido(ruta) : null;
  if (!ruta || !bytes) return responderError(ctx, 404, "Este pago no tiene comprobante");
  ctx.response.headers.set("Content-Type", mimeDeRuta(ruta));
  ctx.response.headers.set("Content-Disposition", `inline; filename="comprobante.${ruta.split(".").pop()}"`);
  ctx.response.headers.set("Cache-Control", "private, no-store");
  ctx.response.headers.set("X-Content-Type-Options", "nosniff");
  ctx.response.body = bytes;
}

export const FinanzasController = {
  async resumen(ctx: Context) {
    try {
      const resumen = await FinanzasModel.resumen();
      ctx.response.body = { ok: true, resumen };
    } catch (e) {
      console.error(e);
      ctx.response.status = 500;
      ctx.response.body = { ok: false, error: "Error al obtener resumen financiero" };
    }
  },

  async listar(ctx: Context) {
    try {
      const pagina = Number(ctx.request.url.searchParams.get("pagina") ?? 1);
      const porPagina = Number(ctx.request.url.searchParams.get("porPagina") ?? 20);
      const data = await FinanzasModel.listar(pagina, porPagina);
      ctx.response.body = { ok: true, ...data };
    } catch (e) {
      console.error(e);
      ctx.response.status = 500;
      ctx.response.body = { ok: false, error: "Error al listar pagos" };
    }
  },

  // GET /api/admin/finanzas/panel — datos de la vista Finanzas (mes actual)
  async panel(ctx: Context) {
    try {
      const panel = await FinanzasModel.panel();
      ctx.response.body = { ok: true, panel };
    } catch (e) {
      console.error(e);
      ctx.response.status = 500;
      ctx.response.body = { ok: false, error: "Error al obtener el panel de finanzas" };
    }
  },

  // GET /api/admin/finanzas/transferencias — lo que se debe a cada psicólogo
  async transferenciasPendientes(ctx: Context) {
    try {
      const psicologos = await FinanzasModel.transferenciasPendientes();
      ctx.response.body = { ok: true, psicologos };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al obtener las transferencias pendientes");
    }
  },

  // cambio: GET /api/admin/finanzas/psicologos — vista "Pagos a psicólogos"
  async pagosPsicologos(ctx: Context) {
    try {
      const psicologos = await FinanzasModel.pagosPsicologos();
      ctx.response.body = { ok: true, psicologos };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al obtener los pagos a psicólogos");
    }
  },

  // cambio: GET /api/admin/finanzas/psicologos/:perfilId/pagos — citas pagadas de un psicólogo
  async pagosDePsicologo(ctx: RouterContext<string>) {
    try {
      const pagos = await FinanzasModel.pagosDePsicologo(ctx.params.perfilId ?? "");
      ctx.response.body = { ok: true, pagos };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al obtener las citas del psicólogo");
    }
  },

  // PATCH /api/admin/finanzas/pagos/:id/transferir  { comprobante? }
  async transferirPago(ctx: RouterContext<string>) {
    const v = transferirPagoSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const n = await FinanzasModel.marcarTransferido({ pagoId: ctx.params.id }, v.data.comprobante);
      if (!n) return responderError(ctx, 404, "Pago no encontrado o ya transferido");
      ctx.response.body = { ok: true, mensaje: "Pago marcado como transferido" };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al marcar la transferencia");
    }
  },

  // PATCH /api/admin/finanzas/psicologos/:perfilId/transferir  { comprobante? }
  async transferirPsicologo(ctx: RouterContext<string>) {
    const v = transferirPagoSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const n = await FinanzasModel.marcarTransferido({ perfilId: ctx.params.perfilId }, v.data.comprobante);
      if (!n) return responderError(ctx, 404, "Ese psicólogo no tiene citas realizadas pendientes de pago");
      ctx.response.body = { ok: true, mensaje: `${n} pago(s) marcados como transferidos` };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al marcar las transferencias");
    }
  },

  // cambio: POST /api/admin/finanzas/psicologos/:perfilId/pagado  (multipart)
  //   comprobante: archivo JPG, PNG o PDF (obligatorio) · numero: N.º del comprobante (opcional)
  // El administrador ya transfirió desde la cuenta principal de Psynex; aquí lo registra
  // con el comprobante, que le llega al psicólogo por notificación, correo y en Finanzas.
  async registrarPago(ctx: RouterContext<string>) {
    const perfilId = ctx.params.perfilId ?? "";
    if (ctx.request.body.type() !== "form-data") return responderError(ctx, 400, "Adjunta el comprobante (imagen o PDF)");
    let archivo: File | null = null;
    let numero = "";
    try {
      const form = await ctx.request.body.formData();
      const a = form.get("comprobante");
      if (a instanceof File && a.size > 0) archivo = a;
      numero = String(form.get("numero") ?? "").trim().slice(0, 80).replace(/[|]/g, "");
    } catch {
      return responderError(ctx, 400, "No se pudo leer el formulario");
    }
    if (!archivo) return responderError(ctx, 400, "Adjunta el comprobante de la transferencia");
    const v = await validarArchivo(archivo, "Comprobante");
    if (!v.ok) return responderError(ctx, 400, v.error);

    try {
      const deuda = await FinanzasModel.deudaPsicologo(perfilId);
      if (!deuda) return responderError(ctx, 404, "Psicólogo no encontrado");
      if (!deuda.Banco) return responderError(ctx, 409, "El psicólogo no tiene una cuenta registrada");
      if (Number(deuda.EstaVerificada) !== 1) return responderError(ctx, 409, "Primero verifica la cuenta del psicólogo");
      if (!(Number(deuda.Citas) > 0)) return responderError(ctx, 409, "Ese psicólogo no tiene citas realizadas pendientes de pago");

      const ruta = await guardarArchivo("comprobantes", perfilId, archivo, v.valor.ext);
      let n = 0;
      try {
        n = await FinanzasModel.marcarTransferido({ perfilId }, `archivo:${ruta}|${numero}`);
      } catch (e) {
        await borrarArchivoSubido(ruta);
        throw e;
      }
      if (!n) { await borrarArchivoSubido(ruta); return responderError(ctx, 409, "No había pagos pendientes"); }

      // Correo con el comprobante adjunto (si falla el correo, el pago igual queda registrado)
      EmailService.enviarComprobantePago({
        to: String(deuda.Email),
        nombre: String(deuda.NombreCompleto),
        total: Number(deuda.Total),
        citas: n,
        numero,
        cuenta: `${deuda.Banco} · ${deuda.TipoCuenta} · ${deuda.TitularCuenta}`,
        adjunto: { nombre: `comprobante-psynex.${v.valor.ext}`, contenido: new Uint8Array(await archivo.arrayBuffer()), tipo: v.valor.mime },
      }).catch((e) => console.error("Correo del comprobante:", e));

      ctx.response.body = { ok: true, mensaje: `Pago registrado (${n} cita(s)). Se le envió el comprobante.` };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al registrar el pago");
    }
  },

  // cambio: GET /api/admin/finanzas/pagos/:id/comprobante
  async comprobante(ctx: RouterContext<string>) {
    try {
      await enviarComprobante(ctx, await FinanzasModel.rutaComprobante(ctx.params.id ?? ""));
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al abrir el comprobante");
    }
  },

  // PATCH /api/admin/finanzas/cuentas/:id/verificar
  async verificarCuenta(ctx: RouterContext<string>) {
    try {
      const ok = await FinanzasModel.verificarCuenta(ctx.params.id ?? "");
      if (!ok) return responderError(ctx, 404, "Cuenta no encontrada");
      ctx.response.body = { ok: true, mensaje: "Cuenta verificada" };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al verificar la cuenta");
    }
  },
};