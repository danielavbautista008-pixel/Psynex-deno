// =====================================================================
// cambio: ARCHIVO NUEVO — REAGENDAR CITA (RF-076, RF-077, RF-078)
//
//  - El psicólogo mueve una cita Pendiente o Confirmada que todavía no
//    ha empezado a otro horario LIBRE de su agenda.
//  - Se guarda la fecha original en "reagendamientoscita" (RF-078).
//  - Al paciente (y a sus acompañantes) le llega campanita + correo (RF-077).
//  - Si ya estaba pagada, sigue pagada; la sala de video es la misma.
// =====================================================================
import { conexion } from "../conexion.ts";
import { horariosLibres } from "../Explorar/PsicologosExplorarModel.ts";
import { EmailService } from "../../Helpers/EmailService.ts";
import type { ReagendarInput } from "../../Validators/Citas/ReagendarValidator.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const ZONA = "America/Bogota";
const DIAS = 30;

const bonita = (fecha: string, hora: string) => {
  const d = new Date(`${fecha}T${hora}:00-05:00`);
  const t = d.toLocaleString("es-CO", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: ZONA });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

async function notificar(usuarioId: string, titulo: string, mensaje: string) {
  await conexion.execute(
    `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
     VALUES (?, ?, 'Sistema', ?, ?, 0, NOW())`,
    [crypto.randomUUID(), usuarioId, titulo.slice(0, 200), mensaje.slice(0, 500)],
  ).catch((e) => console.error("Notificación:", e));
}

// La cita, solo si es de este psicólogo
async function citaDelPsicologo(usuarioId: string, citaId: string) {
  const [c] = await conexion.query(
    `SELECT c.CitaId, c.Estado, c.Modalidad, c.PsicologoId,
            DATE_FORMAT(c.FechaHora, '%Y-%m-%d') AS Fecha, DATE_FORMAT(c.FechaHora, '%H:%i') AS Hora,
            (c.FechaHora <= NOW()) AS YaEmpezo,
            ups.NombreCompleto AS Psicologo,
            pp.UsuarioId AS PacienteUsuario, upa.NombreCompleto AS Paciente, upa.Email AS PacienteEmail
     FROM citas c
     JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
     JOIN usuarios ups ON ups.UsuarioId = ps.UsuarioId
     JOIN perfilpaciente pp ON pp.PerfiluId = c.PacienteId
     JOIN usuarios upa ON upa.UsuarioId = pp.UsuarioId
     WHERE c.CitaId = ? AND ps.UsuarioId = ? LIMIT 1`,
    [citaId, usuarioId],
  ) as Fila[];
  return c ?? null;
}

export const ReagendarModel = {
  // Horarios libres para mover la cita (próximos 30 días)
  async horarios(usuarioId: string, citaId: string) {
    const c = await citaDelPsicologo(usuarioId, citaId);
    if (!c) return { error: "Cita no encontrada.", status: 404 };
    return { dias: await horariosLibres(texto(c.PsicologoId), DIAS) };
  },

  async reagendar(usuarioId: string, citaId: string, d: ReagendarInput): Promise<Resultado<{ ok: true }>> {
    const c = await citaDelPsicologo(usuarioId, citaId);
    if (!c) return { error: "Cita no encontrada.", status: 404 };
    if (!["Pendiente", "Confirmada"].includes(texto(c.Estado))) {
      return { error: "Solo se pueden reagendar citas pendientes o confirmadas.", status: 409 };
    }
    if (Number(c.YaEmpezo ?? 0) === 1) return { error: "Esta cita ya empezó; no se puede reagendar.", status: 409 };
    if (d.fecha === texto(c.Fecha) && d.hora === texto(c.Hora)) {
      return { error: "Elige una fecha u hora distinta a la actual.", status: 400 };
    }

    // El nuevo horario tiene que estar libre en su agenda
    const libres = await horariosLibres(texto(c.PsicologoId), DIAS);
    const libre = libres.some((dia) => dia.fecha === d.fecha && dia.horas.includes(d.hora));
    if (!libre) return { error: "Ese horario ya no está disponible. Elige otro.", status: 409 };

    const antes = `${texto(c.Fecha)} ${texto(c.Hora)}:00`;
    const nueva = `${d.fecha} ${d.hora}:00`;

    await conexion.transaction(async (conn) => {
      // RF-078: se guarda la fecha original
      await conn.execute(
        `INSERT INTO reagendamientoscita (ReagendamientoId, CitaId, FechaAnterior, FechaNueva, Motivo, ReagendadoPor, CreadoEn)
         VALUES (?, ?, ?, ?, ?, 'Psicologo', NOW())`,
        [crypto.randomUUID(), citaId, antes, nueva, d.motivo || null],
      );
      await conn.execute(
        `UPDATE citas SET FechaHora = ?, RecordatorioEnviado = 0 WHERE CitaId = ?`,
        [nueva, citaId],
      );
    });

    // RF-077: aviso al paciente y a sus acompañantes (campanita + correo)
    const textoAntes = bonita(texto(c.Fecha), texto(c.Hora));
    const textoNueva = bonita(d.fecha, d.hora);
    const acompanantes = await conexion.query(
      `SELECT u.UsuarioId, u.NombreCompleto, u.Email
       FROM participantescita pc
       JOIN perfilpaciente pp ON pp.PerfiluId = pc.PacienteId
       JOIN usuarios u ON u.UsuarioId = pp.UsuarioId
       WHERE pc.CitaId = ?`,
      [citaId],
    ).catch(() => []) as Fila[];

    const personas = [
      { id: texto(c.PacienteUsuario), nombre: texto(c.Paciente), email: texto(c.PacienteEmail) },
      ...acompanantes.map((a) => ({ id: texto(a.UsuarioId), nombre: texto(a.NombreCompleto), email: texto(a.Email) })),
    ].filter((p, i, arr) => p.id && arr.findIndex((x) => x.id === p.id) === i);

    for (const p of personas) {
      await notificar(
        p.id,
        "Tu cita fue reagendada",
        `${texto(c.Psicologo)} movió tu cita del ${textoAntes} al ${textoNueva}.${d.motivo ? ` Motivo: ${d.motivo}` : ""}`,
      );
      if (p.email) {
        EmailService.enviarCitaReagendada({
          to: p.email,
          nombre: p.nombre,
          psicologo: texto(c.Psicologo),
          fechaAntes: textoAntes,
          fechaNueva: textoNueva,
          modalidad: texto(c.Modalidad),
          motivo: d.motivo || undefined,
        }).catch((e) => console.error("Correo de reagendamiento:", e));
      }
    }
    return { ok: true };
  },

  // Historial de cambios de fecha de una cita (para mostrar "Antes: ...")
  async historial(citaIds: string[]) {
    if (!citaIds.length) return new Map<string, string>();
    const filas = await conexion.query(
      `SELECT CitaId, DATE_FORMAT(FechaAnterior, '%Y-%m-%d %H:%i') AS Antes
       FROM reagendamientoscita
       WHERE CitaId IN (${citaIds.map(() => "?").join(",")})
       ORDER BY CreadoEn ASC`,
      citaIds,
    ).catch(() => []) as Fila[];
    const mapa = new Map<string, string>();
    // La PRIMERA fecha con la que se agendó
    for (const f of filas) if (!mapa.has(texto(f.CitaId))) mapa.set(texto(f.CitaId), texto(f.Antes));
    return mapa;
  },
};
