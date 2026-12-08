// =====================================================================
// cambio: ARCHIVO NUEVO — CITAS GRATIS / SOLIDARIAS
//
// FLUJO ACTUAL (lo pidió Erika):
//  1. Psynex (el ADMINISTRADOR) le da una CITA GRATIS al paciente
//     (tabla bonossolidarios). Le sugerimos primero a los pacientes con
//     el puntaje de riesgo MÁS ALTO en sus cuestionarios y a los que la pidieron.
//  2. El PACIENTE escoge su psicólogo (uno que activó las citas voluntarias
//     y tiene cupo ese mes), agenda normal y, al pagar, elige
//     "Usar mi cita gratis": la cita queda en $0 y voluntaria.
//  3. Cuando la sesión se completa, PSYNEX LE PAGA al psicólogo con el
//     fondo solidario (FondoModel).
//
// (Abajo queda también la primera versión, donde el admin elegía el
//  psicólogo y el horario; ya no se usa desde las rutas.)
//
//  1. El PACIENTE que no puede pagar pide una cita solidaria (motivo,
//     modalidad) y acepta el consentimiento informado.
//  2. El ADMINISTRADOR la asigna a un psicólogo que ACTIVÓ el modo
//     voluntario (perfilpsicologo.CitasVoluntariasMes > 0) y que todavía
//     tiene cupo ese mes, en uno de sus horarios libres.
//  3. Se crea la cita ya CONFIRMADA y voluntaria (citas.EsVoluntaria = 1)
//     con un pago en $0; al psicólogo y al paciente les llega la notificación.
//  4. Cuando la sesión se completa, el FONDO SOLIDARIO se la reconoce al
//     psicólogo (ver FondoModel).
// Tabla solicitudessolidarias.
// =====================================================================
import { conexion } from "../conexion.ts";
import { horariosLibres } from "../Explorar/PsicologosExplorarModel.ts";
import { ConsentimientoModel } from "../Consentimiento/ConsentimientoModel.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

async function notificar(usuarioId: string, titulo: string, mensaje: string) {
  await conexion.execute(
    `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
     VALUES (UUID(), ?, 'Sistema', ?, ?, 0, NOW())`,
    [usuarioId, titulo.slice(0, 200), mensaje.slice(0, 500)],
  ).catch((e) => console.error("Notificación:", e));
}

const bonita = (fecha: string, hora: string) => {
  const t = new Date(`${fecha}T${hora}:00-05:00`).toLocaleString("es-CO", {
    weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota",
  });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// Citas voluntarias ya asignadas a un psicólogo en el mes de una fecha
async function usadasEnMes(perfilId: string, fecha: string) {
  const [r] = await conexion.query(
    `SELECT COUNT(*) AS n FROM citas WHERE PsicologoId = ? AND EsVoluntaria = 1 AND Estado <> 'Cancelada'
       AND DATE_FORMAT(FechaHora, '%Y-%m') = DATE_FORMAT(?, '%Y-%m')`,
    [perfilId, fecha],
  ) as Fila[];
  return Number(r?.n ?? 0);
}

export const SolidariaModel = {
  // ================= CITAS GRATIS (bonos) =================

  // Pacientes sugeridos: el resultado de cuestionario MÁS ALTO (en % del puntaje
  // máximo) de los últimos 90 días, sin cita gratis disponible. Los 15 primeros.
  async candidatos() {
    const filas = await conexion.query(
      `SELECT pp.UsuarioId, u.NombreCompleto,
              MAX(ROUND(r.PuntajeTotal * 100 / NULLIF(c.PuntajeMaximo, 0))) AS Porcentaje,
              SUBSTRING_INDEX(GROUP_CONCAT(CONCAT(c.NombreCuestionario, ': ', r.Interpretacion)
                ORDER BY r.PuntajeTotal / NULLIF(c.PuntajeMaximo, 0) DESC SEPARATOR '||'), '||', 1) AS Peor
       FROM resultadocuestionario r
       JOIN cuestionarios c ON c.CuestionarioId = r.CuestionarioId
       JOIN perfilpaciente pp ON pp.PerfiluId = r.PacienteId
       JOIN usuarios u ON u.UsuarioId = pp.UsuarioId AND u.EstadoActivo = 1
       WHERE r.FechaRespuesta >= DATE_SUB(NOW(), INTERVAL 90 DAY)
         AND NOT EXISTS (SELECT 1 FROM bonossolidarios b WHERE b.PacienteUsuarioId = pp.UsuarioId AND b.Estado = 'Disponible')
       GROUP BY pp.UsuarioId, u.NombreCompleto
       ORDER BY Porcentaje DESC
       LIMIT 15`,
    ) as Fila[];
    return filas.map((f) => ({
      usuarioId: texto(f.UsuarioId),
      nombre: texto(f.NombreCompleto),
      porcentaje: Number(f.Porcentaje ?? 0),
      resultado: texto(f.Peor),
    }));
  },

  // Bonos que el admin ya entregó (para el historial)
  async bonosEntregados() {
    const filas = await conexion.query(
      `SELECT b.BonoId, b.Estado, b.Motivo, b.CreadoEn, b.VenceEn, u.NombreCompleto AS Paciente
       FROM bonossolidarios b JOIN usuarios u ON u.UsuarioId = b.PacienteUsuarioId
       ORDER BY b.CreadoEn DESC LIMIT 50`,
    ) as Fila[];
    return filas.map((f) => ({ id: texto(f.BonoId), paciente: texto(f.Paciente), estado: texto(f.Estado), motivo: texto(f.Motivo), fecha: f.CreadoEn, vence: f.VenceEn }));
  },

  async otorgar(adminId: string, d: { pacienteUsuarioId: string; motivo: string; solicitudId?: string }): Promise<Resultado<{ ok: true }>> {
    const [p] = await conexion.query(
      `SELECT u.UsuarioId FROM usuarios u JOIN perfilpaciente pp ON pp.UsuarioId = u.UsuarioId
       WHERE u.UsuarioId = ? AND u.EstadoActivo = 1 LIMIT 1`, [d.pacienteUsuarioId],
    ) as Fila[];
    if (!p) return { error: "Paciente no encontrado.", status: 404 };
    const [ya] = await conexion.query(
      `SELECT 1 AS si FROM bonossolidarios WHERE PacienteUsuarioId = ? AND Estado = 'Disponible' LIMIT 1`, [d.pacienteUsuarioId],
    ) as Fila[];
    if (ya) return { error: "Este paciente ya tiene una cita gratis sin usar.", status: 409 };

    await conexion.execute(
      `INSERT INTO bonossolidarios (BonoId, PacienteUsuarioId, Motivo, OtorgadoPorId, Estado, CreadoEn, VenceEn)
       VALUES (UUID(), ?, ?, ?, 'Disponible', NOW(), DATE_ADD(NOW(), INTERVAL 60 DAY))`,
      [d.pacienteUsuarioId, d.motivo, adminId],
    );
    if (d.solicitudId) {
      await conexion.execute(
        `UPDATE solicitudessolidarias SET Estado = 'Asignada', RespondidoEn = NOW() WHERE SolicitudId = ? AND Estado = 'Pendiente'`,
        [d.solicitudId],
      );
    }
    await notificar(d.pacienteUsuarioId, "Psynex te regaló una cita gratis",
      "Escoge tu psicólogo en Especialistas (los que dicen “Recibe citas gratis”), agenda y, al pagar, elige \"Usar mi cita gratis\". Tienes 60 días para usarla.");
    return { ok: true };
  },

  async bonosDisponibles(usuarioId: string) {
    // los vencidos se marcan solos
    await conexion.execute(
      `UPDATE bonossolidarios SET Estado = 'Vencido' WHERE PacienteUsuarioId = ? AND Estado = 'Disponible' AND VenceEn < NOW()`,
      [usuarioId],
    ).catch(() => {});
    const [r] = await conexion.query(
      `SELECT COUNT(*) AS n, MIN(VenceEn) AS vence FROM bonossolidarios WHERE PacienteUsuarioId = ? AND Estado = 'Disponible'`,
      [usuarioId],
    ) as Fila[];
    return { disponibles: Number(r?.n ?? 0), vence: r?.vence ?? null };
  },

  // El paciente paga una cita CONFIRMADA con su cita gratis
  async usarBono(usuarioId: string, citaId: string): Promise<Resultado<{ ok: true }>> {
    const [c] = await conexion.query(
      `SELECT c.CitaId, c.Estado, c.PsicologoId, DATE_FORMAT(c.FechaHora, '%Y-%m-%d') AS Fecha,
              DATE_FORMAT(c.FechaHora, '%Y-%m-%d %H:%i') AS FechaHora,
              ps.CitasVoluntariasMes, ps.UsuarioId AS PsicologoUsuario, up.NombreCompleto AS Paciente,
              (SELECT COUNT(*) FROM pagos pg WHERE pg.CitaId = c.CitaId AND pg.EstadoPago = 'Completado') AS Pagada
       FROM citas c
       JOIN perfilpaciente pp ON pp.PerfiluId = c.PacienteId
       JOIN usuarios up ON up.UsuarioId = pp.UsuarioId
       JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
       WHERE c.CitaId = ? AND pp.UsuarioId = ? LIMIT 1`,
      [citaId, usuarioId],
    ) as Fila[];
    if (!c) return { error: "Cita no encontrada.", status: 404 };
    if (texto(c.Estado) !== "Confirmada") return { error: "Puedes usar tu cita gratis cuando el psicólogo acepte la cita.", status: 409 };
    if (Number(c.Pagada ?? 0) > 0) return { error: "Esta cita ya está pagada.", status: 409 };
    const cupo = Number(c.CitasVoluntariasMes ?? 0);
    if (cupo <= 0) return { error: "Este psicólogo no recibe citas gratis. Elige uno que diga “Recibe citas gratis” en Especialistas.", status: 409 };
    if (await usadasEnMes(texto(c.PsicologoId), texto(c.Fecha)) >= cupo) {
      return { error: "Este psicólogo ya completó sus citas gratis de ese mes. Prueba con otro psicólogo.", status: 409 };
    }

    const [bono] = await conexion.query(
      `SELECT BonoId FROM bonossolidarios WHERE PacienteUsuarioId = ? AND Estado = 'Disponible' AND VenceEn >= NOW()
       ORDER BY VenceEn ASC LIMIT 1`, [usuarioId],
    ) as Fila[];
    if (!bono) return { error: "No tienes citas gratis disponibles.", status: 409 };

    await conexion.transaction(async (conn) => {
      await conn.execute(`UPDATE bonossolidarios SET Estado = 'Usado', CitaId = ?, UsadoEn = NOW() WHERE BonoId = ?`, [citaId, bono.BonoId]);
      await conn.execute(`UPDATE citas SET EsVoluntaria = 1 WHERE CitaId = ?`, [citaId]);
      await conn.execute(`DELETE FROM pagos WHERE CitaId = ? AND EstadoPago = 'Pendiente'`, [citaId]);
      await conn.execute(
        `INSERT INTO pagos (PagoId, CitaId, CompraId, MetodoPagoId, Origen, MontoTotal, MontoAnticipo, MontoPendiente,
                            PorcentajeComision, ComisionPsynex, MontoNeto, EsGratuita, EstadoPago, EstadoTransferencia,
                            Pasarela, ReferenciaPasarela, TransaccionId, FechaPago, CreadoEn)
         VALUES (UUID(), ?, NULL, NULL, 'Individual', 0, 0, 0, 0, 0, 0, 1, 'Completado', 'Transferido',
                 NULL, CONCAT('VOLUNTARIA-', LEFT(?, 8)), NULL, NOW(), NOW())`,
        [citaId, citaId],
      );
    });
    await notificar(texto(c.PsicologoUsuario), "Cita gratis de Psynex",
      `${texto(c.Paciente)} usó una cita gratis de Psynex para su sesión del ${texto(c.FechaHora)}. Psynex te la paga con el fondo solidario cuando la completes.`);
    return { ok: true };
  },

  // ================= (versión anterior) =================
  // ---------------- PACIENTE ----------------
  async miSolicitud(usuarioId: string) {
    const [s] = await conexion.query(
      `SELECT SolicitudId, Estado, Motivo, Modalidad, Respuesta, CreadoEn FROM solicitudessolidarias
       WHERE PacienteUsuarioId = ? ORDER BY CreadoEn DESC LIMIT 1`,
      [usuarioId],
    ) as Fila[];
    return s ? { id: texto(s.SolicitudId), estado: texto(s.Estado), motivo: texto(s.Motivo), modalidad: texto(s.Modalidad), respuesta: texto(s.Respuesta), fecha: s.CreadoEn } : null;
  },

  async pedir(usuarioId: string, d: { motivo: string; modalidad: string }): Promise<Resultado<{ ok: true }>> {
    const [pend] = await conexion.query(
      `SELECT 1 AS si FROM solicitudessolidarias WHERE PacienteUsuarioId = ? AND Estado = 'Pendiente' LIMIT 1`, [usuarioId],
    ) as Fila[];
    if (pend) return { error: "Ya tienes una solicitud en revisión. Te avisaremos pronto.", status: 409 };
    const [mes] = await conexion.query(
      `SELECT COUNT(*) AS n FROM solicitudessolidarias WHERE PacienteUsuarioId = ? AND Estado = 'Asignada'
         AND CreadoEn >= DATE_SUB(NOW(), INTERVAL 30 DAY)`, [usuarioId],
    ) as Fila[];
    if (Number(mes?.n ?? 0) >= 2) return { error: "Este mes ya recibiste 2 citas solidarias. Podrás pedir otra el próximo mes.", status: 409 };

    await conexion.execute(
      `INSERT INTO solicitudessolidarias (SolicitudId, PacienteUsuarioId, Motivo, Modalidad, Estado, CreadoEn)
       VALUES (UUID(), ?, ?, ?, 'Pendiente', NOW())`,
      [usuarioId, d.motivo, d.modalidad],
    );
    // aviso a los administradores (campanita)
    const admins = await conexion.query(`SELECT UsuarioId FROM usuarios WHERE Rol = 'Admin' AND EstadoActivo = 1`) as Fila[];
    for (const a of admins) {
      await notificar(texto(a.UsuarioId), "Nueva solicitud de cita solidaria", "Un paciente pidió una cita solidaria. Asígnala en Fondo solidario.");
    }
    return { ok: true };
  },

  // ---------------- ADMINISTRADOR ----------------
  async pendientes() {
    const filas = await conexion.query(
      `SELECT s.SolicitudId, s.PacienteUsuarioId, s.Motivo, s.Modalidad, s.CreadoEn, u.NombreCompleto AS Paciente
       FROM solicitudessolidarias s JOIN usuarios u ON u.UsuarioId = s.PacienteUsuarioId
       WHERE s.Estado = 'Pendiente' ORDER BY s.CreadoEn ASC`,
    ) as Fila[];
    return filas.map((f) => ({ id: texto(f.SolicitudId), pacienteUsuarioId: texto(f.PacienteUsuarioId), paciente: texto(f.Paciente), motivo: texto(f.Motivo), modalidad: texto(f.Modalidad), fecha: f.CreadoEn }));
  },

  // Psicólogos con modo voluntario activo y cupo libre este mes
  async voluntarios() {
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    const filas = await conexion.query(
      `SELECT ps.PerfilId, u.NombreCompleto, ps.CitasVoluntariasMes, ps.Modalidad,
              (SELECT COUNT(*) FROM citas c WHERE c.PsicologoId = ps.PerfilId AND c.EsVoluntaria = 1 AND c.Estado <> 'Cancelada'
                 AND DATE_FORMAT(c.FechaHora, '%Y-%m') = DATE_FORMAT(?, '%Y-%m')) AS Usadas
       FROM perfilpsicologo ps JOIN usuarios u ON u.UsuarioId = ps.UsuarioId
       WHERE ps.CitasVoluntariasMes > 0 AND ps.EstaVerificado = 1 AND u.EstadoActivo = 1
       ORDER BY u.NombreCompleto`,
      [hoy],
    ) as Fila[];
    return filas.map((f) => ({
      id: texto(f.PerfilId),
      nombre: texto(f.NombreCompleto),
      modalidad: texto(f.Modalidad),
      cupo: Number(f.CitasVoluntariasMes ?? 0),
      quedan: Math.max(0, Number(f.CitasVoluntariasMes ?? 0) - Number(f.Usadas ?? 0)),
    })).filter((p) => p.quedan > 0);
  },

  async horarios(perfilId: string) {
    return await horariosLibres(perfilId, 30);
  },

  async asignar(solicitudId: string, d: { psicologoId: string; fecha: string; hora: string }): Promise<Resultado<{ ok: true }>> {
    const [s] = await conexion.query(
      `SELECT s.SolicitudId, s.Estado, s.Motivo, s.Modalidad, s.PacienteUsuarioId, pp.PerfiluId, up.NombreCompleto AS Paciente
       FROM solicitudessolidarias s
       JOIN usuarios up ON up.UsuarioId = s.PacienteUsuarioId
       JOIN perfilpaciente pp ON pp.UsuarioId = s.PacienteUsuarioId
       WHERE s.SolicitudId = ? LIMIT 1`,
      [solicitudId],
    ) as Fila[];
    if (!s) return { error: "Solicitud no encontrada.", status: 404 };
    if (texto(s.Estado) !== "Pendiente") return { error: "Esta solicitud ya fue atendida.", status: 409 };

    const [ps] = await conexion.query(
      `SELECT ps.PerfilId, ps.UsuarioId, ps.CitasVoluntariasMes, u.NombreCompleto,
              COALESCE(ca.DuracionMinutos, 60) AS Duracion
       FROM perfilpsicologo ps JOIN usuarios u ON u.UsuarioId = ps.UsuarioId
       LEFT JOIN configuracionagenda ca ON ca.PerfilId = ps.PerfilId
       WHERE ps.PerfilId = ? AND ps.CitasVoluntariasMes > 0 LIMIT 1`,
      [d.psicologoId],
    ) as Fila[];
    if (!ps) return { error: "Ese psicólogo no tiene activo el modo voluntario.", status: 409 };
    if (await usadasEnMes(d.psicologoId, d.fecha) >= Number(ps.CitasVoluntariasMes)) {
      return { error: "Ese psicólogo ya no tiene cupo de citas voluntarias en ese mes.", status: 409 };
    }
    const libres = await horariosLibres(d.psicologoId, 30);
    if (!libres.some((x) => x.fecha === d.fecha && x.horas.includes(d.hora))) {
      return { error: "Ese horario ya no está libre. Elige otro.", status: 409 };
    }

    const citaId = crypto.randomUUID();
    const modalidad = texto(s.Modalidad) === "Presencial" ? "Presencial" : "Virtual";
    await conexion.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO citas (CitaId, PacienteId, PsicologoId, FechaHora, DuracionMinutos, Modalidad, TipoCita, Formato,
                            Estado, RazonConsulta, LinkVideollamada, RecordatorioEnviado, EsVoluntaria, CreadoEn)
         VALUES (?, ?, ?, ?, ?, ?, 'Individual', 'Individual', 'Confirmada', ?, NULL, 0, 1, NOW())`,
        [citaId, texto(s.PerfiluId), d.psicologoId, `${d.fecha} ${d.hora}:00`, Number(ps.Duracion), modalidad, `Cita solidaria: ${texto(s.Motivo)}`.slice(0, 500)],
      );
      if (modalidad === "Virtual") {
        await conn.execute(`INSERT INTO salasvideollamada (SalaId, CitaId, EstadoSala, CreadoEn) VALUES (UUID(), ?, 'Activa', NOW())`, [citaId]);
      }
      // pago en $0: el paciente no paga; el fondo se la reconoce al psicólogo al completarse
      await conn.execute(
        `INSERT INTO pagos (PagoId, CitaId, CompraId, MetodoPagoId, Origen, MontoTotal, MontoAnticipo, MontoPendiente,
                            PorcentajeComision, ComisionPsynex, MontoNeto, EsGratuita, EstadoPago, EstadoTransferencia,
                            Pasarela, ReferenciaPasarela, TransaccionId, FechaPago, CreadoEn)
         VALUES (UUID(), ?, NULL, NULL, 'Individual', 0, 0, 0, 0, 0, 0, 1, 'Completado', 'Transferido',
                 NULL, CONCAT('VOLUNTARIA-', LEFT(?, 8)), NULL, NOW(), NOW())`,
        [citaId, citaId],
      );
      await conn.execute(
        `UPDATE solicitudessolidarias SET Estado = 'Asignada', CitaId = ?, RespondidoEn = NOW() WHERE SolicitudId = ?`,
        [citaId, solicitudId],
      );
    });
    // el paciente aceptó el consentimiento al pedirla: queda registrado con este psicólogo
    await ConsentimientoModel.registrar(texto(s.PacienteUsuarioId), d.psicologoId, "solicitud-solidaria").catch(() => {});

    const cuando = bonita(d.fecha, d.hora);
    await notificar(texto(s.PacienteUsuarioId), "Te asignamos tu cita solidaria",
      `Tienes una cita gratis con ${texto(ps.NombreCompleto)} el ${cuando} (${modalidad.toLowerCase()}). La ves en Mis citas.`);
    await notificar(texto(ps.UsuarioId), "Psynex te asignó una cita voluntaria",
      `Gracias por ayudar. Atenderás a ${texto(s.Paciente)} el ${cuando} (${modalidad.toLowerCase()}). El fondo solidario te reconoce la sesión al completarla.`);
    return { ok: true };
  },

  async rechazar(solicitudId: string, respuesta: string): Promise<Resultado<{ ok: true }>> {
    const [s] = await conexion.query(
      `SELECT PacienteUsuarioId, Estado FROM solicitudessolidarias WHERE SolicitudId = ? LIMIT 1`, [solicitudId],
    ) as Fila[];
    if (!s) return { error: "Solicitud no encontrada.", status: 404 };
    if (texto(s.Estado) !== "Pendiente") return { error: "Esta solicitud ya fue atendida.", status: 409 };
    await conexion.execute(
      `UPDATE solicitudessolidarias SET Estado = 'Rechazada', Respuesta = ?, RespondidoEn = NOW() WHERE SolicitudId = ?`,
      [respuesta, solicitudId],
    );
    await notificar(texto(s.PacienteUsuarioId), "Sobre tu cita solidaria",
      `Por ahora no pudimos asignarte una cita solidaria. ${respuesta}`.trim());
    return { ok: true };
  },
};
