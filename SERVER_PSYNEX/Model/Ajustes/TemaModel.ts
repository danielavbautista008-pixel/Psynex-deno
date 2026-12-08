// =====================================================================
// cambio: ARCHIVO NUEVO — color y modo oscuro guardados en el perfil
// (RF-033 y RF-034). Sirve para todos los roles. Tabla: ajustesusuario
// (columnas ColorPreferido y TemaOscuro, que ya existían).
// =====================================================================
import { conexion } from "../conexion.ts";

type Fila = Record<string, unknown>;

export const TemaModel = {
  async obtener(usuarioId: string) {
    const [a] = await conexion.query(
      `SELECT ColorPreferido, TemaOscuro FROM ajustesusuario WHERE UsuarioId = ? LIMIT 1`,
      [usuarioId],
    ) as Fila[];
    return {
      color: a?.ColorPreferido ? String(a.ColorPreferido) : null,
      oscuro: Number(a?.TemaOscuro ?? 0) === 1,
    };
  },

  async guardar(usuarioId: string, d: { color?: string; oscuro?: boolean }) {
    const [a] = await conexion.query(
      `SELECT AjusteId FROM ajustesusuario WHERE UsuarioId = ? LIMIT 1`,
      [usuarioId],
    ) as Fila[];
    if (a) {
      await conexion.execute(
        `UPDATE ajustesusuario
         SET ColorPreferido = COALESCE(?, ColorPreferido),
             TemaOscuro = COALESCE(?, TemaOscuro),
             ActualizadoEn = NOW()
         WHERE AjusteId = ?`,
        [d.color ?? null, d.oscuro === undefined ? null : (d.oscuro ? 1 : 0), a.AjusteId],
      );
    } else {
      await conexion.execute(
        `INSERT INTO ajustesusuario (AjusteId, UsuarioId, Idioma, TemaOscuro, Notificaciones, ActualizadoEn, ColorPreferido)
         VALUES (?, ?, 'es', ?, 1, NOW(), ?)`,
        [crypto.randomUUID(), usuarioId, d.oscuro ? 1 : 0, d.color ?? null],
      );
    }
  },
};
