// =====================================================================
// cambio: ARCHIVO NUEVO — EL PACIENTE PIDE CAMBIAR LA FECHA DE SU CITA
//  - Solo quien agendó, con la cita Pendiente o Confirmada y sin empezar.
//  - Elige un horario LIBRE del psicólogo; queda una solicitud "Pendiente"
//    (tabla solicitudesreagendar) y al psicólogo le llega la campanita.
//  - El psicólogo la ACEPTA (la cita se mueve con ReagendarModel, que
//    guarda el historial y avisa con correo) o la RECHAZA (le avisa al paciente).
//  - Solo puede haber una solicitud pendiente por cita.
// =====================================================================
import { conexion } from "../conexion.ts";
import { horariosLibres } from "../Explorar/PsicologosExplorarModel.ts";
import { ReagendarModel } from "./ReagendarModel.ts";
import type { ReagendarInput } from "../../Validators/Citas/ReagendarValidator.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

const bonita = (fecha: string, hora: string) => {
  const t = new Date(`${fecha}T${hora}:00-05:00`).toLocaleString("es-CO", {
    weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota",
  });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

async function notificar(usuarioId: string, titulo: string, mensaje: string) {
  await conexion.execute(
    `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
     VALUES (UUID(), ?, 'Sistema', ?, ?, 0, NOW())`,
    [usuarioId, titulo.slice(0, 200), mensaje.slice(0, 500)],
  ).catch((e) => console.error("Notificación:", e));
}

// La cita, solo si este paciente es quien la agendó
async function citaDelPaciente(usuarioId: string, citaId: string) {
  const [c] = await conexion.query(
    `SELECT c.CitaId, c.Estado, c.PsicologoId, (c.FechaHora <= NOW()) AS YaEmpezo,
            DATE_FORMAT(c.FechaHora, '%Y-%m-%d') AS Fecha, DATE_FORMAT(c.FechaHora, '%H:%i') AS Hora,
            upa.NombreCompleto AS Paciente, ps.UsuarioId AS PsicologoUsuario
     FROM citas c
     JOIN perfilpaciente pp ON pp.PerfiluId = c.PacienteId
     JOIN usuarios upa ON upa.UsuarioId = pp.UsuarioId
     JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
     WHERE c.CitaId = ? AND pp.UsuarioId = ? LIMIT 1`,
    [citaId, usuarioId],
  ) as Fila[];
  return c ?? null;
}

export const SolicitudReagendarModel = {
  async horarios(usuarioId: string, citaId: string) {
    const c = await citaDelPaciente(usuarioId, citaId);
    if (!c) return { error: "Cita no encontrada.", status: 404 };
    return { dias: await horariosLibres(texto(c.PsicologoId), 30) };
  },

  async solicitar(usuarioId: string, citaId: string, d: ReagendarInput): Promise<Resultado<{ ok: true }>> {
    const c = await citaDelPaciente(usuarioId, citaId);
    if (!c) return { error: "Cita no encontrada.", status: 404 };
    if (!["Pendiente", "Confirmada"].includes(texto(c.Estado))) {
      return { error: "Solo puedes pedir cambio de una cita pendiente o confirmada.", status: 409 };
    }
    if (Number(c.YaEmpezo ?? 0) === 1) return { error: "La cita ya empezó.", status: 409 };
    if (d.fecha === texto(c.Fecha) && d.hora === texto(c.Hora)) {
      return { error: "Elige una fecha u hora distinta a la actual.", status: 400 };
    }
    const [ya] = await conexion.query(
      `SELECT 1 AS si FROM solicitudesreagendar WHERE CitaId = ? AND Estado = 'Pendiente' LIMIT 1`, [citaId],
    ) as Fila[];
    if (ya) return { error: "Ya pediste un cambio para esta cita. Espera la respuesta del psicólogo.", status: 409 };

    const libres = await horariosLibres(texto(c.PsicologoId), 30);
    if (!libres.some((dia) => dia.fecha === d.fecha && dia.horas.includes(d.hora))) {
      return { error: "Ese horario ya no está disponible. Elige otro.", status: 409 };
    }

    await conexion.execute(
      `INSERT INTO solicitudesreagendar (SolicitudId, CitaId, FechaPropuesta, Motivo, Estado, CreadoEn)
       VALUES (UUID(), ?, ?, ?, 'Pendiente', NOW())`,
      [citaId, `${d.fecha} ${d.hora}:00`, d.motivo || null],
    );
    await notificar(
      texto(c.PsicologoUsuario),
      "Te piden cambiar una cita",
      `${texto(c.Paciente)} pide mover la cita del ${bonita(texto(c.Fecha), texto(c.Hora))} al ${bonita(d.fecha, d.hora)}.${d.motivo ? ` Motivo: ${d.motivo}` : ""} Respóndele en Citas.`,
    );
    return { ok: true };
  },

  // El psicólogo acepta o rechaza
  async responder(psicologoUsuarioId: string, solicitudId: string, aceptar: boolean): Promise<Resultado<{ ok: true }>> {
    const [s] = await conexion.query(
      `SELECT s.SolicitudId, s.CitaId, s.Estado, s.Motivo,
              DATE_FORMAT(s.FechaPropuesta, '%Y-%m-%d') AS Fecha, DATE_FORMAT(s.FechaPropuesta, '%H:%i') AS Hora,
              pp.UsuarioId AS PacienteUsuario, ups.NombreCompleto AS Psicologo
       FROM solicitudesreagendar s
       JOIN citas c ON c.CitaId = s.CitaId
       JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
       JOIN usuarios ups ON ups.UsuarioId = ps.UsuarioId
       JOIN perfilpaciente pp ON pp.PerfiluId = c.PacienteId
       WHERE s.SolicitudId = ? AND ps.UsuarioId = ? LIMIT 1`,
      [solicitudId, psicologoUsuarioId],
    ) as Fila[];
    if (!s) return { error: "Solicitud no encontrada.", status: 404 };
    if (texto(s.Estado) !== "Pendiente") return { error: "Esta solicitud ya fue respondida.", status: 409 };

    if (aceptar) {
      const r = await ReagendarModel.reagendar(psicologoUsuarioId, texto(s.CitaId), {
        fecha: texto(s.Fecha),
        hora: texto(s.Hora),
        motivo: "A pedido del paciente",
      });
      if ("error" in r) return r;
    } else {
      await notificar(
        texto(s.PacienteUsuario),
        "No se pudo cambiar tu cita",
        `${texto(s.Psicologo)} no pudo moverla al ${bonita(texto(s.Fecha), texto(s.Hora))}. Tu cita sigue en la fecha original; puedes pedir otro horario.`,
      );
    }
    await conexion.execute(
      `UPDATE solicitudesreagendar SET Estado = ?, RespondidoEn = NOW() WHERE SolicitudId = ?`,
      [aceptar ? "Aceptada" : "Rechazada", solicitudId],
    );
    return { ok: true };
  },
};
