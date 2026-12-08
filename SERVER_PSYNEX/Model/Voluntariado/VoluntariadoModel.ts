// =====================================================================
// cambio: ARCHIVO NUEVO — CITAS VOLUNTARIAS (la decisión es del psicólogo)
//
// El psicólogo sigue cobrando normal, pero puede elegir cuántas citas al
// mes quiere regalar (perfilpsicologo.CitasVoluntariasMes, 0 = ninguna).
// En sus citas próximas sin pagar le sale "Hacer voluntaria":
//   - la cita queda marcada (citas.EsVoluntaria = 1)
//   - se guarda un pago en $0 (EsGratuita = 1) para que el paciente ya
//     no tenga que pagarla
//   - se le avisa al paciente y a sus acompañantes
// Cuando la sesión se completa, el FONDO SOLIDARIO se la reconoce al
// psicólogo (ver FondoModel).
// =====================================================================
import { conexion } from "../conexion.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

async function perfilDe(usuarioId: string) {
  const [p] = await conexion.query(
    `SELECT p.PerfilId, u.NombreCompleto, COALESCE(p.CitasVoluntariasMes, 0) AS CitasVoluntariasMes
     FROM perfilpsicologo p JOIN usuarios u ON u.UsuarioId = p.UsuarioId
     WHERE p.UsuarioId = ? LIMIT 1`,
    [usuarioId],
  ) as Fila[];
  return p ? { perfilId: texto(p.PerfilId), nombre: texto(p.NombreCompleto), cupo: Number(p.CitasVoluntariasMes) || 0 } : null;
}

// Citas voluntarias ya usadas en el mes de una fecha ('YYYY-MM-DD ...')
async function usadasEnMes(perfilId: string, fecha: string) {
  const [r] = await conexion.query(
    `SELECT COUNT(*) AS n FROM citas
     WHERE PsicologoId = ? AND EsVoluntaria = 1 AND Estado <> 'Cancelada'
       AND DATE_FORMAT(FechaHora, '%Y-%m') = DATE_FORMAT(?, '%Y-%m')`,
    [perfilId, fecha],
  ) as Fila[];
  return Number(r?.n ?? 0);
}

async function notificar(usuarioId: string, titulo: string, mensaje: string) {
  await conexion.execute(
    `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
     VALUES (UUID(), ?, 'Sistema', ?, ?, 0, NOW())`,
    [usuarioId, titulo, mensaje.slice(0, 500)],
  ).catch((e) => console.error("Notificación:", e));
}

export const VoluntariadoModel = {
  async ver(usuarioId: string): Promise<Resultado<{ citasMes: number; usadasMes: number }>> {
    const p = await perfilDe(usuarioId);
    if (!p) return { error: "No tienes perfil de psicólogo", status: 403 };
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    return { citasMes: p.cupo, usadasMes: await usadasEnMes(p.perfilId, hoy) };
  },

  async guardar(usuarioId: string, citasMes: number): Promise<Resultado<{ ok: true }>> {
    const p = await perfilDe(usuarioId);
    if (!p) return { error: "No tienes perfil de psicólogo", status: 403 };
    // ServicioVoluntario = 1 si ofrece al menos una (así sale en Explorar)
    await conexion.execute(
      `UPDATE perfilpsicologo SET CitasVoluntariasMes = ?, ServicioVoluntario = ? WHERE PerfilId = ?`,
      [citasMes, citasMes > 0 ? 1 : 0, p.perfilId],
    );
    return { ok: true };
  },

  async hacerVoluntaria(usuarioId: string, citaId: string): Promise<Resultado<{ ok: true; quedan: number }>> {
    const p = await perfilDe(usuarioId);
    if (!p) return { error: "No tienes perfil de psicólogo", status: 403 };
    if (p.cupo <= 0) {
      return { error: "Primero elige en Mi perfil cuántas citas voluntarias quieres ofrecer al mes.", status: 409 };
    }

    const [c] = await conexion.query(
      `SELECT c.CitaId, c.Estado, c.EsVoluntaria, c.PacienteId,
              DATE_FORMAT(c.FechaHora, '%Y-%m-%d %H:%i') AS FechaHora,
              pa.UsuarioId AS PacienteUsuarioId,
              (SELECT COUNT(*) FROM pagos pg WHERE pg.CitaId = c.CitaId AND pg.EstadoPago = 'Completado') AS Pagada
       FROM citas c
       LEFT JOIN perfilpaciente pa ON pa.PerfiluId = c.PacienteId
       WHERE c.CitaId = ? AND c.PsicologoId = ? LIMIT 1`,
      [citaId, p.perfilId],
    ) as Fila[];
    if (!c) return { error: "Cita no encontrada", status: 404 };
    if (Number(c.EsVoluntaria ?? 0) === 1) return { error: "Esta cita ya es voluntaria.", status: 409 };
    if (!["Pendiente", "Confirmada"].includes(texto(c.Estado))) {
      return { error: "Solo puedes hacer voluntaria una cita pendiente o confirmada.", status: 409 };
    }
    if (Number(c.Pagada ?? 0) > 0) return { error: "El paciente ya pagó esta cita.", status: 409 };

    const fh = texto(c.FechaHora);
    const usadas = await usadasEnMes(p.perfilId, fh);
    if (usadas >= p.cupo) {
      return { error: `Ya usaste tus ${p.cupo} citas voluntarias de ese mes. Puedes subir la cantidad en Mi perfil.`, status: 409 };
    }

    await conexion.transaction(async (conn) => {
      await conn.execute(`UPDATE citas SET EsVoluntaria = 1 WHERE CitaId = ?`, [citaId]);
      // intentos de pago sin terminar ya no sirven
      await conn.execute(`DELETE FROM pagos WHERE CitaId = ? AND EstadoPago = 'Pendiente'`, [citaId]);
      // pago en $0: el paciente ya no paga nada
      await conn.execute(
        `INSERT INTO pagos
           (PagoId, CitaId, CompraId, MetodoPagoId, Origen, MontoTotal, MontoAnticipo, MontoPendiente,
            PorcentajeComision, ComisionPsynex, MontoNeto, EsGratuita, EstadoPago, EstadoTransferencia,
            Pasarela, ReferenciaPasarela, TransaccionId, FechaPago, CreadoEn)
         VALUES (UUID(), ?, NULL, NULL, 'Individual', 0, 0, 0, 0, 0, 0, 1, 'Completado', 'Transferido',
                 NULL, CONCAT('VOLUNTARIA-', LEFT(?, 8)), NULL, NOW(), NOW())`,
        [citaId, citaId],
      );
    });

    const fecha = `${fh.slice(8, 10)}/${fh.slice(5, 7)}/${fh.slice(0, 4)}`;
    const hh = Number(fh.slice(11, 13));
    const hora = `${((hh + 11) % 12) + 1}:${fh.slice(14, 16)} ${hh >= 12 ? "p. m." : "a. m."}`;
    const mensaje = `${p.nombre} decidió regalarte la cita del ${fecha} a las ${hora}: es una sesión voluntaria y no tienes que pagarla.`;
    if (c.PacienteUsuarioId) await notificar(texto(c.PacienteUsuarioId), "Tu cita es gratis", mensaje);
    const acomp = await conexion.query(
      `SELECT pa.UsuarioId FROM participantescita pc JOIN perfilpaciente pa ON pa.PerfiluId = pc.PacienteId
       WHERE pc.CitaId = ? AND pc.PacienteId <> ?`,
      [citaId, texto(c.PacienteId)],
    ) as Fila[];
    for (const a of acomp) await notificar(texto(a.UsuarioId), "Tu cita es gratis", mensaje);

    return { ok: true, quedan: p.cupo - usadas - 1 };
  },
};
