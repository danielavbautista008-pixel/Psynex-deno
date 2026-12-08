// =====================================================================
// cambio: ARCHIVO NUEVO — CONSENTIMIENTO INFORMADO (Ley 1090 de 2006)
// Antes de la PRIMERA cita con cada psicólogo, el paciente lee y acepta el
// consentimiento informado. Queda guardado con la versión del texto, la
// fecha y la IP (tabla consentimientos). Con un psicólogo nuevo se pide otra vez.
// =====================================================================
import { conexion } from "../conexion.ts";

export const VERSION_CONSENTIMIENTO = "1.0";

export const ConsentimientoModel = {
  async tiene(pacienteUsuarioId: string, psicologoPerfilId: string): Promise<boolean> {
    const [f] = await conexion.query(
      `SELECT 1 AS si FROM consentimientos WHERE PacienteUsuarioId = ? AND PsicologoId = ? LIMIT 1`,
      [pacienteUsuarioId, psicologoPerfilId],
    ) as { si: number }[];
    return !!f;
  },

  async registrar(pacienteUsuarioId: string, psicologoPerfilId: string, ip: string) {
    await conexion.execute(
      `INSERT IGNORE INTO consentimientos (ConsentimientoId, PacienteUsuarioId, PsicologoId, Version, Ip, AceptadoEn)
       VALUES (UUID(), ?, ?, ?, ?, NOW())`,
      [pacienteUsuarioId, psicologoPerfilId, VERSION_CONSENTIMIENTO, ip.slice(0, 45)],
    );
  },

  // Para el psicólogo: fecha en que su paciente aceptó (o null)
  async fecha(pacienteUsuarioId: string, psicologoPerfilId: string): Promise<string | null> {
    const [f] = await conexion.query(
      `SELECT DATE_FORMAT(AceptadoEn, '%Y-%m-%d %H:%i') AS fecha FROM consentimientos
       WHERE PacienteUsuarioId = ? AND PsicologoId = ? LIMIT 1`,
      [pacienteUsuarioId, psicologoPerfilId],
    ) as { fecha: string }[];
    return f?.fecha ?? null;
  },
};
