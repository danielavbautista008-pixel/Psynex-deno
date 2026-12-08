import { conexion } from "../conexion.ts";
import type { ListarCitasPsicologoQuery } from "../../Validators/Psicologo/CitasPsicologoValidator.ts";

const FROM_JOINS = `
  FROM citas c
  LEFT JOIN perfilpaciente pp ON pp.PerfiluId = c.PacienteId
  LEFT JOIN usuarios up ON up.UsuarioId = COALESCE(pp.UsuarioId, c.PacienteId)
`;

export const CitasPsicologoModel = {

  // Lista paginada de SUS citas
  async listar(perfilId: string, filtros: ListarCitasPsicologoQuery) {
    const condiciones: string[] = ["c.PsicologoId = ?"];
    const params: (string | number)[] = [perfilId];

    if (filtros.estado && filtros.estado !== "todos") {
      condiciones.push("c.Estado = ?");
      params.push(filtros.estado);
    }
    if (filtros.fechaDesde) {
      condiciones.push("DATE(c.FechaHora) >= ?");
      params.push(filtros.fechaDesde);
    }
    if (filtros.fechaHasta) {
      condiciones.push("DATE(c.FechaHora) <= ?");
      params.push(filtros.fechaHasta);
    }

    const where = `WHERE ${condiciones.join(" AND ")}`;
    const offset = (filtros.pagina - 1) * filtros.porPagina;

    const countResult = await conexion.query(
      `SELECT COUNT(*) AS total ${FROM_JOINS} ${where}`,
      params,
    );
    const total = Number(countResult[0]?.total ?? 0);

    const datos = await conexion.query(
      `SELECT
         c.CitaId, c.FechaHora, c.DuracionMinutos, c.Modalidad, c.Estado,
         c.RazonConsulta, c.LinkVideollamada, c.CreadoEn, c.PacienteId,
         c.Direccion, c.Indicaciones, -- cambio: lugar de la cita presencial
         c.EsVoluntaria, -- cambio: cita regalada por el psicólogo
         -- cambio: el paciente pidió cambiar la fecha (solicitud pendiente)
         (SELECT s.SolicitudId FROM solicitudesreagendar s
           WHERE s.CitaId = c.CitaId AND s.Estado = 'Pendiente' LIMIT 1) AS SolicitudCambioId,
         (SELECT DATE_FORMAT(s.FechaPropuesta, '%Y-%m-%d %H:%i') FROM solicitudesreagendar s
           WHERE s.CitaId = c.CitaId AND s.Estado = 'Pendiente' LIMIT 1) AS CambioPropuesto,
         (SELECT s.Motivo FROM solicitudesreagendar s
           WHERE s.CitaId = c.CitaId AND s.Estado = 'Pendiente' LIMIT 1) AS CambioMotivo,
         COALESCE(up.NombreCompleto, 'Paciente') AS PacienteNombre,
         COALESCE(up.Email, '') AS PacienteEmail,
         up.FechaNacimiento AS PacienteFechaNacimiento,
         c.TipoCita,
         c.Formato,
         -- Acompañantes de una cita de pareja o familiar ("Ana Ruiz, Luis Ruiz")
         (SELECT GROUP_CONCAT(ua.NombreCompleto ORDER BY pc.AgregadoEn SEPARATOR ', ')
            FROM participantescita pc
            JOIN perfilpaciente pa ON pa.PerfiluId = pc.PacienteId
            JOIN usuarios ua ON ua.UsuarioId = pa.UsuarioId
           WHERE pc.CitaId = c.CitaId) AS Acompanantes,
         -- Estado del último pago de la cita (null si todavía no hay pago)
         (SELECT pg.EstadoPago FROM pagos pg
           WHERE pg.CitaId = c.CitaId
           ORDER BY pg.CreadoEn DESC LIMIT 1) AS EstadoPago
       ${FROM_JOINS}
       ${where}
       ORDER BY c.FechaHora DESC
       LIMIT ? OFFSET ?`,
      [...params, filtros.porPagina, offset],
    );

    return { datos, total };
  },

  // Para la vista Inicio
  async resumenHoy(perfilId: string) {
    const row = (await conexion.query(
      `SELECT
         COUNT(*) AS totalHoy,
         SUM(CASE WHEN Estado = 'Pendiente' THEN 1 ELSE 0 END) AS pendientes,
         SUM(CASE WHEN Estado = 'Confirmada' THEN 1 ELSE 0 END) AS confirmadas,
         SUM(CASE WHEN Estado = 'Completada' THEN 1 ELSE 0 END) AS completadas
       FROM citas
       WHERE PsicologoId = ? AND DATE(FechaHora) = CURDATE()`,
      [perfilId],
    ))[0] ?? {};

    const proximas = await conexion.query(
      `SELECT
         c.CitaId, c.FechaHora, c.Modalidad, c.Estado,
         COALESCE(up.NombreCompleto, 'Paciente') AS PacienteNombre
       ${FROM_JOINS}
       WHERE c.PsicologoId = ?
         AND c.FechaHora >= NOW()
         AND c.Estado IN ('Pendiente', 'Confirmada')
       ORDER BY c.FechaHora ASC
       LIMIT 5`,
      [perfilId],
    );

    return {
      totalHoy: Number(row.totalHoy ?? 0),
      pendientes: Number(row.pendientes ?? 0),
      confirmadas: Number(row.confirmadas ?? 0),
      completadas: Number(row.completadas ?? 0),
      proximasCitas: proximas,
    };
  },

  async buscarPorId(citaId: string, perfilId: string) {
    const rows = await conexion.query(
      `SELECT
         c.*,
         COALESCE(up.NombreCompleto, 'Paciente') AS PacienteNombre,
         COALESCE(up.Email, '') AS PacienteEmail
       ${FROM_JOINS}
       WHERE c.CitaId = ? AND c.PsicologoId = ?
       LIMIT 1`,
      [citaId, perfilId],
    );
    return rows[0] ?? null;
  },

  // Acompañantes de una cita (pareja o familia), para avisarles también
  async acompanantes(citaId: string) {
    return await conexion.query(
      `SELECT u.UsuarioId, u.NombreCompleto, u.Email
       FROM participantescita pc
       JOIN perfilpaciente pa ON pa.PerfiluId = pc.PacienteId
       JOIN usuarios u ON u.UsuarioId = pa.UsuarioId AND u.EstadoActivo = 1
       WHERE pc.CitaId = ?`,
      [citaId],
    ) as { UsuarioId: string; NombreCompleto: string; Email: string }[];
  },

  // Cambia el estado de UNA cita del psicólogo.
  //  - Cancelada: guarda la fecha de cancelación (la usan las estadísticas).
  //  - Confirmada + Virtual: crea la sala de videollamada de la cita
  //    (una sola por cita; si ya existe no se duplica).
  async cambiarEstado(
    citaId: string,
    perfilId: string,
    estado: string,
    extras?: { linkVideollamada?: string; direccion?: string; indicaciones?: string },
    // cambio: si se cancela una cita ya pagada con dinero, aquí se devuelve
    // el pago que queda en 'Reembolso' (para avisarle al administrador)
    salida?: { reembolso: Record<string, unknown> | null },
  ): Promise<boolean> {
    const existe = await this.buscarPorId(citaId, perfilId);
    if (!existe) return false;

    await conexion.transaction(async (conn) => {
      const campos = ["Estado = ?"];
      const valores: unknown[] = [estado];

      if (extras?.linkVideollamada) {
        campos.push("LinkVideollamada = ?");
        valores.push(extras.linkVideollamada);
      }
      if (estado === "Cancelada") {
        campos.push("CanceladaEn = NOW()");
      }
      // cambio: cita presencial confirmada -> se guarda el lugar. Si el
      // psicólogo no escribió una dirección, se usa la de su perfil.
      if (estado === "Confirmada" && existe.Modalidad === "Presencial") {
        campos.push("Direccion = COALESCE(NULLIF(?, ''), (SELECT ps.Direccion FROM perfilpsicologo ps WHERE ps.PerfilId = ?))");
        valores.push(extras?.direccion ?? "", perfilId);
        campos.push("Indicaciones = NULLIF(?, '')");
        valores.push(extras?.indicaciones ?? "");
      }

      await conn.execute(
        `UPDATE citas SET ${campos.join(", ")} WHERE CitaId = ? AND PsicologoId = ?`,
        [...valores, citaId, perfilId],
      );

      // cambio: al cancelar, el pago de la cita se resuelve igual que cuando
      // cancela el paciente:
      //  - pago pendiente / en revisión -> se quita
      //  - pagada con PAQUETE o con BENEFICIO de empresa -> se devuelve la sesión
      //  - pagada con dinero -> queda 'Reembolso' para que el admin la devuelva
      if (estado === "Cancelada") {
        const pagos = await conn.query(
          `SELECT p.PagoId, p.Origen, p.CompraId, p.EstadoPago, p.MontoTotal, p.ReferenciaPasarela,
                  (SELECT pa.UsuarioId FROM citas c JOIN perfilpaciente pa ON pa.PerfiluId = c.PacienteId
                   WHERE c.CitaId = p.CitaId) AS PacienteUsuarioId
           FROM pagos p WHERE p.CitaId = ? FOR UPDATE`,
          [citaId],
        ) as Record<string, unknown>[];
        for (const p of pagos) {
          const origen = String(p.Origen ?? "");
          const estadoPago = String(p.EstadoPago ?? "");
          // (el pago en $0 de una cita voluntaria también se quita)
          if (estadoPago === "Pendiente" || String(p.ReferenciaPasarela ?? "").startsWith("VOLUNTARIA-")) {
            await conn.execute(`DELETE FROM pagos WHERE PagoId = ?`, [p.PagoId]);
          } else if (estadoPago === "Completado" && origen === "Paquete" && p.CompraId) {
            await conn.execute(
              `UPDATE comprasplanes SET SesionesUsadas = GREATEST(SesionesUsadas - 1, 0) WHERE CompraId = ?`,
              [p.CompraId],
            );
            await conn.execute(`DELETE FROM pagos WHERE PagoId = ?`, [p.PagoId]);
          } else if (estadoPago === "Completado" && origen === "Empresarial") {
            await conn.execute(
              `UPDATE empleadosvinculados e
               JOIN codigosvinculacion cv ON cv.ContratoId = e.ContratoId
               SET e.SesionesUsadas = GREATEST(e.SesionesUsadas - 1, 0)
               WHERE e.UsuarioId = ? AND cv.Codigo = ?`,
              [p.PacienteUsuarioId, String(p.ReferenciaPasarela ?? "")],
            );
            await conn.execute(`DELETE FROM pagos WHERE PagoId = ?`, [p.PagoId]);
          } else if (estadoPago === "Completado") {
            await conn.execute(`UPDATE pagos SET EstadoPago = 'Reembolso' WHERE PagoId = ?`, [p.PagoId]);
            if (salida) salida.reembolso = p;
          }
        }
      }

      if (estado === "Confirmada" && existe.Modalidad === "Virtual") {
        await conn.execute(
          `INSERT IGNORE INTO salasvideollamada (SalaId, CitaId, EstadoSala, CreadoEn)
           VALUES (?, ?, 'Activa', NOW())`,
          [crypto.randomUUID(), citaId],
        );
      }
    });
    return true;
  },
};