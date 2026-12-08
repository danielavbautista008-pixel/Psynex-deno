import type { Context, RouterContext } from "../../Dependencies/dependencias.ts";
import { responderImagen } from "../../Helpers/Imagen.ts";
import {
  agendarCitaSchema,
  disponibilidadSchema,
  listarPsicologosSchema,
  resenaSchema,
} from "../../Validators/Explorar/ExplorarValidator.ts";
import { PsicologosExplorarModel } from "../../Model/Explorar/PsicologosExplorarModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";
import { ConsentimientoModel } from "../../Model/Consentimiento/ConsentimientoModel.ts"; // cambio: consentimiento informado
import { ipDe } from "../../Helpers/LimiteIntentos.ts";
import { ListaEspera } from "../../Helpers/ListaEspera.ts"; // cambio: lista de espera

const esUuid = (v: string | undefined) =>
  !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export const PsicologosExplorarController = {

  // GET /api/explorar/psicologos?busqueda=&especialidad=&modalidad=
  async listar(ctx: Context) {
    const v = listarPsicologosSchema.safeParse(Object.fromEntries(ctx.request.url.searchParams));
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const [psicologos, especialidades] = await Promise.all([
        PsicologosExplorarModel.listar(v.data),
        PsicologosExplorarModel.especialidadesConPsicologos(),
      ]);
      ctx.response.body = { ok: true, total: psicologos.length, psicologos, especialidades };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al listar psicólogos");
    }
  },

  // GET /api/explorar/psicologos/:id
  async perfil(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    try {
      const psicologo = await PsicologosExplorarModel.perfil(ctx.params.id!);
      if (!psicologo) return responderError(ctx, 404, "Psicólogo no encontrado");
      ctx.response.body = { ok: true, psicologo };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al obtener el perfil");
    }
  },

  // GET /api/explorar/psicologos/:id/foto  (devuelve la imagen, no JSON)
  async foto(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Sin foto");
    try {
      const img = await PsicologosExplorarModel.foto(ctx.params.id!);
      if (!img) return responderError(ctx, 404, "Sin foto");
      // cambio: sin caché de 1 hora, así la foto nueva se ve apenas se cambia
      await responderImagen(ctx, img, true);
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al obtener la foto");
    }
  },

  // GET /api/explorar/psicologos/:id/disponibilidad?dias=14
  async disponibilidad(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    const v = disponibilidadSchema.safeParse(Object.fromEntries(ctx.request.url.searchParams));
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const dias = await PsicologosExplorarModel.disponibilidad(ctx.params.id!, v.data.dias);
      if (!dias) return responderError(ctx, 404, "Psicólogo no encontrado");
      ctx.response.body = { ok: true, dias };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al consultar la disponibilidad");
    }
  },

  // POST /api/explorar/psicologos/:id/citas   (solo pacientes con sesión)
  async agendar(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    const v = agendarCitaSchema.safeParse(await leerBody(ctx));
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      // cambio: CONSENTIMIENTO INFORMADO antes de la primera cita con este psicólogo.
      // Si no lo ha aceptado, se responde 428 y el frontend le muestra el texto.
      const pacienteId = String(ctx.state.usuario.id);
      if (!(await ConsentimientoModel.tiene(pacienteId, ctx.params.id!))) {
        if (v.data.consentimiento !== true) {
          ctx.response.status = 428;
          ctx.response.body = { ok: false, requiereConsentimiento: true, error: "Antes de tu primera cita con este psicólogo debes aceptar el consentimiento informado." };
          return;
        }
        await ConsentimientoModel.registrar(pacienteId, ctx.params.id!, ipDe(ctx));
      }
      const r = await PsicologosExplorarModel.agendar(String(ctx.state.usuario.id), ctx.params.id!, v.data);
      if ("error" in r) return responderError(ctx, r.status ?? 400, r.error ?? "No se pudo agendar");
      ctx.response.status = 201;
      ctx.response.body = {
        ok: true,
        citaId: r.citaId,
        mensaje: "Tu solicitud fue enviada. El psicólogo debe confirmarla.",
      };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al agendar la cita");
    }
  },

  // cambio: GET /api/explorar/psicologos/:id/consentimiento -> { aceptado }
  // (para mostrar el paso del consentimiento dentro de la ventana de agendar)
  async consentimiento(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    try {
      ctx.response.body = { ok: true, aceptado: await ConsentimientoModel.tiene(String(ctx.state.usuario.id), ctx.params.id!) };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo revisar el consentimiento");
    }
  },

  // cambio: LISTA DE ESPERA (paciente con sesión)
  //   GET    /api/explorar/psicologos/:id/lista-espera -> { anotado }
  //   POST   /api/explorar/psicologos/:id/lista-espera -> anotarse
  //   DELETE /api/explorar/psicologos/:id/lista-espera -> salir
  async listaEspera(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    const paciente = String(ctx.state.usuario.id);
    try {
      const metodo = ctx.request.method;
      if (metodo === "POST") await ListaEspera.anotar(paciente, ctx.params.id!);
      if (metodo === "DELETE") await ListaEspera.salir(paciente, ctx.params.id!);
      ctx.response.body = { ok: true, anotado: await ListaEspera.estaAnotado(paciente, ctx.params.id!) };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "No se pudo actualizar la lista de espera. ¿Ya ejecutaste mejoras_psynex.sql?");
    }
  },

  // GET /api/explorar/psicologos/:id/mi-resena  (paciente con sesión)
  // ¿Puede calificar a este psicólogo?
  async estadoResena(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    try {
      const e = await PsicologosExplorarModel.estadoResena(String(ctx.state.usuario.id), ctx.params.id!);
      ctx.response.body = { ok: true, estado: e.estado };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al revisar la reseña");
    }
  },

  // POST /api/explorar/psicologos/:id/resenas  { puntaje, comentario }
  async crearResena(ctx: RouterContext<string>) {
    if (!esUuid(ctx.params.id)) return responderError(ctx, 404, "Psicólogo no encontrado");
    const v = resenaSchema.safeParse(await leerBody(ctx));
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    try {
      const r = await PsicologosExplorarModel.crearResena(String(ctx.state.usuario.id), ctx.params.id!, v.data);
      if ("error" in r) return responderError(ctx, r.status ?? 400, r.error ?? "No se pudo guardar la reseña");
      ctx.response.status = 201;
      ctx.response.body = { ok: true, mensaje: "¡Gracias! Tu reseña quedó publicada." };
    } catch (e) {
      console.error(e);
      responderError(ctx, 500, "Error al guardar la reseña");
    }
  },
};
