// =====================================================================
// cambio: ARCHIVO NUEVO — LISTA DE ESPERA
// Si un psicólogo no tiene horarios que le sirvan, el paciente se anota.
// Cuando se libera un horario (alguien cancela una cita), a todos los
// anotados con ese psicólogo les llega una notificación y salen de la lista.
// Tabla listaespera (PacienteUsuarioId + PsicologoId únicos).
// =====================================================================
import { conexion } from "../Model/conexion.ts";

export const ListaEspera = {
  async estaAnotado(pacienteUsuarioId: string, psicologoId: string) {
    const [f] = await conexion.query(
      `SELECT 1 AS si FROM listaespera WHERE PacienteUsuarioId = ? AND PsicologoId = ? LIMIT 1`,
      [pacienteUsuarioId, psicologoId],
    ) as { si: number }[];
    return !!f;
  },

  async anotar(pacienteUsuarioId: string, psicologoId: string) {
    await conexion.execute(
      `INSERT IGNORE INTO listaespera (EsperaId, PacienteUsuarioId, PsicologoId, CreadoEn) VALUES (UUID(), ?, ?, NOW())`,
      [pacienteUsuarioId, psicologoId],
    );
  },

  async salir(pacienteUsuarioId: string, psicologoId: string) {
    await conexion.execute(`DELETE FROM listaespera WHERE PacienteUsuarioId = ? AND PsicologoId = ?`, [pacienteUsuarioId, psicologoId]);
  },

  // Se liberó un horario: avisar a todos y vaciar la lista de ese psicólogo. Nunca lanza error.
  async avisar(psicologoId: string) {
    try {
      const filas = await conexion.query(
        `SELECT le.PacienteUsuarioId, u.NombreCompleto AS Psicologo
         FROM listaespera le
         JOIN perfilpsicologo ps ON ps.PerfilId = le.PsicologoId
         JOIN usuarios u ON u.UsuarioId = ps.UsuarioId
         WHERE le.PsicologoId = ?`,
        [psicologoId],
      ) as { PacienteUsuarioId: string; Psicologo: string }[];
      for (const f of filas) {
        await conexion.execute(
          `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
           VALUES (UUID(), ?, 'Sistema', 'Se liberó un horario', ?, 0, NOW())`,
          [f.PacienteUsuarioId, `Se liberó un horario con ${f.Psicologo}. Entra a su perfil en Especialistas y agéndalo antes de que lo tome alguien más.`],
        );
      }
      if (filas.length) await conexion.execute(`DELETE FROM listaespera WHERE PsicologoId = ?`, [psicologoId]);
    } catch (e) {
      console.error("Lista de espera:", e);
    }
  },
};
