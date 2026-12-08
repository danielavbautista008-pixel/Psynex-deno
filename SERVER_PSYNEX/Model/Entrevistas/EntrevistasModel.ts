// =====================================================================
// cambio: ARCHIVO NUEVO — ENTREVISTAS de empresa a psicólogo y la
// CALIFICACIÓN que da la empresa después de la entrevista.
//
// Reglas:
//  - Solo se agenda entrevista a postulaciones en estado "Aceptado"
//    (el postulante pasó a la siguiente fase) y de ofertas de la empresa.
//  - Virtual: se usa la sala de videollamada de Psynex (/Sala/<id>).
//    Presencial: se indica la dirección.
//  - No se cruza con citas ni con otras entrevistas del psicólogo.
//  - La empresa califica (1 a 5) solo entrevistas Realizadas, una vez.
//  - Las calificaciones las ven el psicólogo y las empresas.
// Tablas: entrevistas, calificacionesempresa, postulaciones,
// ofertaslaborales, perfilempresa, usuarios, perfilpsicologo, citas,
// notificaciones.
// =====================================================================
import { conexion } from "../conexion.ts";
import { EmailService } from "../../Helpers/EmailService.ts";
import type { AgendarEntrevistaInput, CalificarEntrevistaInput } from "../../Validators/Entrevistas/EntrevistasValidator.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

const ZONA = "America/Bogota";
// La sala abre 10 minutos antes y cierra 30 minutos después (igual que las citas)
const MINUTOS_ANTES = 10;
const MINUTOS_DESPUES = 30;

// "2026-11-20" + "15:30" en hora de Colombia
const fechaColombia = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-05:00`);
const textoFecha = (d: Date) =>
  d.toLocaleString("es-CO", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: ZONA });

const SIN_PERFIL = { error: "No encontramos el perfil de tu empresa.", status: 404 };
const NO_EXISTE = { error: "No encontramos esta entrevista.", status: 404 };

async function empresaDe(usuarioId: string) {
  const [f] = await conexion.query(
    `SELECT PerfileId, NombreEmpresa FROM perfilempresa WHERE UsuarioId = ? LIMIT 1`,
    [usuarioId],
  ) as Fila[];
  return f ? { perfilId: texto(f.PerfileId), nombre: texto(f.NombreEmpresa) } : null;
}

async function notificar(usuarioId: string, titulo: string, mensaje: string) {
  await conexion.execute(
    `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
     VALUES (?, ?, 'Sistema', ?, ?, 0, NOW())`,
    [crypto.randomUUID(), usuarioId, titulo.slice(0, 200), mensaje.slice(0, 500)],
  ).catch((e) => console.error("Notificación:", e));
}

// Texto base + nota de la empresa, sin pasar de 500 caracteres (límite de la tabla)
function conNota(base: string, etiqueta: string, nota: string) {
  if (!nota) return base;
  const espacio = 500 - base.length - etiqueta.length - 4;
  if (espacio < 20) return base;
  const corta = nota.length > espacio ? `${nota.slice(0, espacio - 1)}…` : nota;
  return `${base} ${etiqueta}: "${corta}"`;
}

// Nombre y correo de un usuario (para el correo de aviso)
async function contacto(usuarioId: string) {
  const [u] = await conexion.query(
    `SELECT NombreCompleto, Email FROM usuarios WHERE UsuarioId = ? LIMIT 1`,
    [usuarioId],
  ) as Fila[];
  return u ? { nombre: texto(u.NombreCompleto), email: texto(u.Email) } : null;
}

// El correo nunca frena la acción: si falla, solo queda en la consola
function correo(datos: Parameters<typeof EmailService.enviarAvisoEntrevista>[0]) {
  if (!datos.to) return;
  EmailService.enviarAvisoEntrevista(datos).catch((e) => console.error("Correo de entrevista:", e));
}

const hora12 = (d: Date) => d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: ZONA });
const diaLargo = (d: Date) => {
  const t = d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: ZONA });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// Datos comunes de una entrevista para mostrar en las listas
function aEntrevista(f: Fila) {
  const fecha = new Date(f.FechaHora as string);
  const duracion = Number(f.DuracionMinutos ?? 30) || 30;
  const abre = new Date(fecha.getTime() - MINUTOS_ANTES * 60_000);
  const cierra = new Date(fecha.getTime() + (duracion + MINUTOS_DESPUES) * 60_000);
  const ahora = Date.now();
  const estado = texto(f.Estado) || "Programada";
  return {
    id: texto(f.EntrevistaId),
    postulacionId: texto(f.PostulacionId),
    fechaHora: fecha.toISOString(),
    duracionMinutos: duracion,
    modalidad: texto(f.Modalidad) || "Virtual",
    lugar: texto(f.Lugar),
    mensaje: texto(f.Mensaje),
    estado,
    canceladaPor: texto(f.CanceladaPor) || null,
    oferta: texto(f.Titulo),
    // La sala se puede abrir desde 10 min antes hasta 30 min después
    salaAbierta: estado === "Programada" && texto(f.Modalidad) === "Virtual" &&
      ahora >= abre.getTime() && ahora <= cierra.getTime(),
    yaEmpezo: ahora >= fecha.getTime(),
    calificacion: f.Puntaje === null || f.Puntaje === undefined
      ? null
      : { puntaje: Number(f.Puntaje), comentario: texto(f.Comentario) },
  };
}

export const EntrevistasModel = {
  // ------------------------------------------------------------------
  // EMPRESA: agendar entrevista a un postulante aceptado
  // ------------------------------------------------------------------
  async agendar(usuarioId: string, postulacionId: string, d: AgendarEntrevistaInput): Promise<Resultado<{ id: string }>> {
    const emp = await empresaDe(usuarioId);
    if (!emp) return SIN_PERFIL;

    const [p] = await conexion.query(
      `SELECT po.Estado, po.UsuarioId, o.Titulo
       FROM postulaciones po
       JOIN ofertaslaborales o ON o.OfertaId = po.OfertaId
       WHERE po.PostulacionId = ? AND o.PerfileId = ? LIMIT 1`,
      [postulacionId, emp.perfilId],
    ) as Fila[];
    if (!p) return { error: "Postulación no encontrada.", status: 404 };
    if (texto(p.Estado) !== "Aceptado") {
      return { error: "Solo puedes agendar entrevista a postulantes aceptados. Primero acepta la postulación.", status: 409 };
    }

    const cuando = fechaColombia(d.fecha, d.hora);
    if (Number.isNaN(cuando.getTime())) return { error: "La fecha o la hora no son válidas.", status: 400 };
    if (cuando.getTime() < Date.now() + 5 * 60_000) {
      return { error: "La entrevista debe ser al menos 5 minutos después de la hora actual.", status: 400 };
    }
    if (cuando.getTime() > Date.now() + 90 * 86_400_000) {
      return { error: "Agenda la entrevista dentro de los próximos 3 meses.", status: 400 };
    }

    const [ya] = await conexion.query(
      `SELECT EntrevistaId FROM entrevistas WHERE PostulacionId = ? AND Estado = 'Programada' LIMIT 1`,
      [postulacionId],
    ) as Fila[];
    if (ya) {
      return { error: "Este postulante ya tiene una entrevista programada. Cancélala si quieres agendar otra.", status: 409 };
    }

    // ¿El psicólogo ya tiene una cita o una entrevista a esa hora?
    const psicologo = texto(p.UsuarioId);
    const inicio = `${d.fecha} ${d.hora}:00`;
    const [cruce] = await conexion.query(
      `SELECT 1 AS x FROM citas c
       JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
       WHERE ps.UsuarioId = ? AND c.Estado IN ('Pendiente', 'Confirmada')
         AND c.FechaHora < DATE_ADD(?, INTERVAL ? MINUTE)
         AND DATE_ADD(c.FechaHora, INTERVAL c.DuracionMinutos MINUTE) > ?
       UNION ALL
       SELECT 1 AS x FROM entrevistas e
       WHERE e.PsicologoUsuarioId = ? AND e.Estado = 'Programada'
         AND e.FechaHora < DATE_ADD(?, INTERVAL ? MINUTE)
         AND DATE_ADD(e.FechaHora, INTERVAL e.DuracionMinutos MINUTE) > ?
       LIMIT 1`,
      [psicologo, inicio, d.duracionMinutos, inicio, psicologo, inicio, d.duracionMinutos, inicio],
    ) as Fila[];
    if (cruce) {
      return { error: "El psicólogo ya tiene una cita o una entrevista a esa hora. Elige otra hora.", status: 409 };
    }

    const id = crypto.randomUUID();
    await conexion.execute(
      `INSERT INTO entrevistas (EntrevistaId, PostulacionId, PerfileId, PsicologoUsuarioId, FechaHora,
                                DuracionMinutos, Modalidad, Lugar, Mensaje, Estado, CreadoEn)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Programada', NOW())`,
      [id, postulacionId, emp.perfilId, psicologo, inicio, d.duracionMinutos, d.modalidad,
        d.modalidad === "Presencial" ? d.lugar : null, d.mensaje || null],
    );

    const virtual = d.modalidad === "Virtual";
    // Campanita: modalidad, fecha, lugar o cómo entrar, y el mensaje de la empresa
    await notificar(
      psicologo,
      `Tienes una entrevista con ${emp.nombre}`,
      conNota(
        `${emp.nombre} te invitó a una entrevista ${virtual ? "virtual" : "presencial"} para "${texto(p.Titulo)}" ` +
          `el ${textoFecha(cuando)}. ` +
          (virtual
            ? "Entra desde Ofertas laborales > Mis entrevistas (la sala abre 10 minutos antes)."
            : `Lugar: ${d.lugar}.`),
        "Mensaje de la empresa",
        d.mensaje,
      ),
    );

    // Correo con los mismos datos
    const ps = await contacto(psicologo);
    if (ps) {
      correo({
        to: ps.email,
        nombre: ps.nombre,
        titulo: `Tienes una entrevista con ${emp.nombre}`,
        mensaje: `${emp.nombre} revisó tu postulación y te invitó a una entrevista ${virtual ? "virtual" : "presencial"}.`,
        detalles: [
          ["Oferta", texto(p.Titulo)],
          ["Fecha", diaLargo(cuando)],
          ["Hora", hora12(cuando)],
          ["Duración", `${d.duracionMinutos} minutos`],
          ["Modalidad", virtual ? "Virtual, en la sala de videollamada de Psynex (abre 10 minutos antes)" : "Presencial"],
          ["Lugar", virtual ? "" : d.lugar],
        ],
        nota: d.mensaje,
        notaTitulo: `Mensaje de ${emp.nombre}`,
        ruta: "/Psicologos/Entrevistas",
        boton: virtual ? "Ver mi entrevista" : "Ver mis entrevistas",
      });
    }
    return { id };
  },

  // ------------------------------------------------------------------
  // EMPRESA: sus entrevistas
  // ------------------------------------------------------------------
  async listarEmpresa(usuarioId: string): Promise<Resultado<Record<string, unknown>[]>> {
    const emp = await empresaDe(usuarioId);
    if (!emp) return SIN_PERFIL;
    const filas = await conexion.query(
      `SELECT e.*, o.Titulo, u.NombreCompleto, u.Email, ps.PerfilId,
              (ps.Foto IS NOT NULL AND ps.Foto LIKE 'data:image/%') AS TieneFoto, CRC32(ps.Foto) AS FotoV,
              ce.Puntaje, ce.Comentario
       FROM entrevistas e
       JOIN postulaciones po ON po.PostulacionId = e.PostulacionId
       JOIN ofertaslaborales o ON o.OfertaId = po.OfertaId
       JOIN usuarios u ON u.UsuarioId = e.PsicologoUsuarioId
       LEFT JOIN perfilpsicologo ps ON ps.UsuarioId = u.UsuarioId
       LEFT JOIN calificacionesempresa ce ON ce.EntrevistaId = e.EntrevistaId
       WHERE e.PerfileId = ?
       ORDER BY e.FechaHora DESC`,
      [emp.perfilId],
    ) as Fila[];
    return filas.map((f) => ({
      ...aEntrevista(f),
      // cambio: notas privadas del entrevistador (solo las ve la empresa)
      notas: texto(f.NotasEmpresa),
      psicologo: {
        usuarioId: texto(f.PsicologoUsuarioId),
        perfilId: f.PerfilId ? texto(f.PerfilId) : null,
        nombre: texto(f.NombreCompleto),
        email: texto(f.Email),
        tieneFoto: Number(f.TieneFoto ?? 0) === 1,
        fotoVersion: texto(f.FotoV),
      },
    }));
  },

  // ------------------------------------------------------------------
  // PSICÓLOGO: sus entrevistas y lo que opinan las empresas
  // ------------------------------------------------------------------
  async listarPsicologo(usuarioId: string) {
    const filas = await conexion.query(
      `SELECT e.*, o.Titulo, pe.PerfileId AS EmpresaId, pe.NombreEmpresa,
              (pe.Logo IS NOT NULL AND pe.Logo LIKE 'data:image/%') AS TieneLogo,
              ce.Puntaje, ce.Comentario
       FROM entrevistas e
       JOIN perfilempresa pe ON pe.PerfileId = e.PerfileId
       JOIN postulaciones po ON po.PostulacionId = e.PostulacionId
       JOIN ofertaslaborales o ON o.OfertaId = po.OfertaId
       LEFT JOIN calificacionesempresa ce ON ce.EntrevistaId = e.EntrevistaId
       WHERE e.PsicologoUsuarioId = ?
       ORDER BY e.FechaHora DESC`,
      [usuarioId],
    ) as Fila[];
    const entrevistas = filas.map((f) => ({
      ...aEntrevista(f),
      empresa: { id: texto(f.EmpresaId), nombre: texto(f.NombreEmpresa), tieneLogo: Number(f.TieneLogo ?? 0) === 1 },
    }));
    return { entrevistas, opiniones: await this.opiniones(usuarioId) };
  },

  // Promedio y comentarios de las empresas sobre un psicólogo
  async opiniones(psicologoUsuarioId: string) {
    const [r] = await conexion.query(
      `SELECT ROUND(AVG(Puntaje), 1) AS Promedio, COUNT(*) AS Total
       FROM calificacionesempresa WHERE PsicologoUsuarioId = ?`,
      [psicologoUsuarioId],
    ) as Fila[];
    const lista = await conexion.query(
      `SELECT ce.Puntaje, ce.Comentario, ce.CreadoEn, pe.NombreEmpresa, o.Titulo
       FROM calificacionesempresa ce
       JOIN perfilempresa pe ON pe.PerfileId = ce.PerfileId
       JOIN entrevistas e ON e.EntrevistaId = ce.EntrevistaId
       JOIN postulaciones po ON po.PostulacionId = e.PostulacionId
       JOIN ofertaslaborales o ON o.OfertaId = po.OfertaId
       WHERE ce.PsicologoUsuarioId = ?
       ORDER BY ce.CreadoEn DESC
       LIMIT 50`,
      [psicologoUsuarioId],
    ) as Fila[];
    return {
      promedio: r?.Promedio === null || r?.Promedio === undefined ? null : Number(r.Promedio),
      total: Number(r?.Total ?? 0),
      lista: lista.map((f) => ({
        puntaje: Number(f.Puntaje),
        comentario: texto(f.Comentario),
        fecha: f.CreadoEn,
        empresa: texto(f.NombreEmpresa),
        oferta: texto(f.Titulo),
      })),
    };
  },

  // ------------------------------------------------------------------
  // Cancelar (la empresa o el psicólogo). Se le avisa a la otra parte.
  // ------------------------------------------------------------------
  async cancelar(usuarioId: string, rol: "Empresa" | "Psicologo", entrevistaId: string, motivo: string): Promise<Resultado<{ ok: true }>> {
    const [e] = await conexion.query(
      `SELECT e.Estado, e.FechaHora, e.PsicologoUsuarioId, pe.UsuarioId AS EmpresaUsuario, pe.NombreEmpresa,
              u.NombreCompleto AS Psicologo
       FROM entrevistas e
       JOIN perfilempresa pe ON pe.PerfileId = e.PerfileId
       JOIN usuarios u ON u.UsuarioId = e.PsicologoUsuarioId
       WHERE e.EntrevistaId = ? AND ${rol === "Empresa" ? "pe.UsuarioId" : "e.PsicologoUsuarioId"} = ?
       LIMIT 1`,
      [entrevistaId, usuarioId],
    ) as Fila[];
    if (!e) return NO_EXISTE;
    if (texto(e.Estado) !== "Programada") return { error: "Solo se pueden cancelar entrevistas programadas.", status: 409 };

    await conexion.execute(
      `UPDATE entrevistas SET Estado = 'Cancelada', CanceladaPor = ? WHERE EntrevistaId = ? AND Estado = 'Programada'`,
      [rol, entrevistaId],
    );

    const fecha = new Date(e.FechaHora as string);
    const cuando = textoFecha(fecha);
    const quien = rol === "Empresa" ? texto(e.NombreEmpresa) : texto(e.Psicologo);
    const avisarA = rol === "Empresa" ? texto(e.PsicologoUsuarioId) : texto(e.EmpresaUsuario);

    // Campanita + correo a la otra parte
    await notificar(avisarA, "Entrevista cancelada",
      conNota(`${quien} canceló la entrevista del ${cuando}.`, "Motivo", motivo));

    const otro = await contacto(avisarA);
    if (otro) {
      correo({
        to: otro.email,
        nombre: rol === "Empresa" ? otro.nombre : texto(e.NombreEmpresa) || otro.nombre,
        titulo: "Entrevista cancelada",
        mensaje: `${quien} canceló la entrevista que tenían programada.`,
        detalles: [["Fecha", diaLargo(fecha)], ["Hora", hora12(fecha)]],
        nota: motivo,
        notaTitulo: "Motivo",
        ruta: rol === "Empresa" ? "/Psicologos/Entrevistas" : "/Empresa/Entrevistas",
      });
    }
    return { ok: true };
  },

  // ------------------------------------------------------------------
  // EMPRESA: marcar como realizada (desde que empieza la entrevista)
  // ------------------------------------------------------------------
  async realizada(usuarioId: string, entrevistaId: string): Promise<Resultado<{ ok: true }>> {
    const emp = await empresaDe(usuarioId);
    if (!emp) return SIN_PERFIL;
    const [e] = await conexion.query(
      `SELECT Estado, FechaHora FROM entrevistas WHERE EntrevistaId = ? AND PerfileId = ? LIMIT 1`,
      [entrevistaId, emp.perfilId],
    ) as Fila[];
    if (!e) return NO_EXISTE;
    if (texto(e.Estado) === "Realizada") return { ok: true };
    if (texto(e.Estado) !== "Programada") return { error: "Esta entrevista fue cancelada.", status: 409 };
    if (Date.now() < new Date(e.FechaHora as string).getTime()) {
      return { error: "Podrás marcarla como realizada cuando llegue la hora de la entrevista.", status: 409 };
    }
    await conexion.execute(
      `UPDATE entrevistas SET Estado = 'Realizada' WHERE EntrevistaId = ? AND Estado = 'Programada'`,
      [entrevistaId],
    );
    return { ok: true };
  },

  // ------------------------------------------------------------------
  // EMPRESA: notas privadas del entrevistador (en la sala o después).
  // El psicólogo NO las ve.
  // ------------------------------------------------------------------
  async guardarNotas(usuarioId: string, entrevistaId: string, notas: string): Promise<Resultado<{ ok: true }>> {
    const emp = await empresaDe(usuarioId);
    if (!emp) return SIN_PERFIL;
    const r = await conexion.execute(
      `UPDATE entrevistas SET NotasEmpresa = ?, NotasActualizadas = NOW()
       WHERE EntrevistaId = ? AND PerfileId = ?`,
      [notas.trim() || null, entrevistaId, emp.perfilId],
    );
    if ((r.affectedRows ?? 0) === 0) return NO_EXISTE;
    return { ok: true };
  },

  // Notas de la empresa para la sala (si la columna aún no existe, vacío)
  async notas(entrevistaId: string): Promise<string> {
    const [f] = await conexion.query(
      `SELECT NotasEmpresa FROM entrevistas WHERE EntrevistaId = ? LIMIT 1`,
      [entrevistaId],
    ).catch(() => []) as Fila[];
    return texto(f?.NotasEmpresa);
  },

  // ------------------------------------------------------------------
  // EMPRESA: calificar al psicólogo (solo entrevistas realizadas, 1 vez)
  // ------------------------------------------------------------------
  async calificar(usuarioId: string, entrevistaId: string, d: CalificarEntrevistaInput): Promise<Resultado<{ ok: true }>> {
    const emp = await empresaDe(usuarioId);
    if (!emp) return SIN_PERFIL;
    const [e] = await conexion.query(
      `SELECT e.Estado, e.PsicologoUsuarioId,
              (SELECT COUNT(*) FROM calificacionesempresa ce WHERE ce.EntrevistaId = e.EntrevistaId) AS Ya
       FROM entrevistas e WHERE e.EntrevistaId = ? AND e.PerfileId = ? LIMIT 1`,
      [entrevistaId, emp.perfilId],
    ) as Fila[];
    if (!e) return NO_EXISTE;
    if (texto(e.Estado) !== "Realizada") {
      return { error: "Solo puedes calificar entrevistas realizadas. Primero márcala como realizada.", status: 409 };
    }
    if (Number(e.Ya ?? 0) > 0) return { error: "Ya calificaste esta entrevista.", status: 409 };

    await conexion.execute(
      `INSERT INTO calificacionesempresa (CalificacionId, EntrevistaId, PerfileId, PsicologoUsuarioId, Puntaje, Comentario, CreadoEn)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [crypto.randomUUID(), entrevistaId, emp.perfilId, texto(e.PsicologoUsuarioId), d.puntaje, d.comentario || null],
    );
    await notificar(
      texto(e.PsicologoUsuarioId),
      "Una empresa calificó tu entrevista",
      conNota(
        `${emp.nombre} te calificó con ${d.puntaje} de 5 estrellas. Puedes verlo en Ofertas laborales > Mis entrevistas.`,
        "Comentario",
        d.comentario,
      ),
    );

    const ps = await contacto(texto(e.PsicologoUsuarioId));
    if (ps) {
      correo({
        to: ps.email,
        nombre: ps.nombre,
        titulo: "Una empresa calificó tu entrevista",
        mensaje: `${emp.nombre} calificó tu entrevista con ${d.puntaje} de 5 estrellas.`,
        detalles: [["Calificación", `${"★".repeat(d.puntaje)}${"☆".repeat(5 - d.puntaje)} (${d.puntaje} de 5)`]],
        nota: d.comentario,
        notaTitulo: "Comentario de la empresa",
        ruta: "/Psicologos/Entrevistas",
        boton: "Ver mis opiniones",
      });
    }
    return { ok: true };
  },
};
