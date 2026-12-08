// =====================================================================
// cambio: ARCHIVO NUEVO — MODERAR RESEÑAS (administrador)
// El administrador ve los comentarios que dejan los pacientes y puede
// OCULTAR uno ofensivo o con datos personales. El puntaje (estrellas)
// sigue contando en el promedio; solo se oculta el texto.
// Columna calificacionescita.ComentarioOculto (0 = visible, 1 = oculto).
// =====================================================================
import { conexion } from "../conexion.ts";

type Fila = Record<string, unknown>;
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export const ResenasModel = {
  async listar() {
    const filas = await conexion.query(
      `SELECT cc.CalificacionId, cc.Puntaje, cc.Comentario, cc.CreadoEn, cc.ComentarioOculto,
              up.NombreCompleto AS Paciente, ups.NombreCompleto AS Psicologo
       FROM calificacionescita cc
       JOIN citas c ON c.CitaId = cc.CitaId
       JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
       JOIN usuarios ups ON ups.UsuarioId = ps.UsuarioId
       LEFT JOIN perfilpaciente pp ON pp.PerfiluId = cc.PacienteId
       LEFT JOIN usuarios up ON up.UsuarioId = pp.UsuarioId
       WHERE cc.Comentario IS NOT NULL AND TRIM(cc.Comentario) <> ''
       ORDER BY cc.CreadoEn DESC
       LIMIT 200`,
    ) as Fila[];
    return filas.map((f) => ({
      id: texto(f.CalificacionId),
      puntaje: Number(f.Puntaje ?? 0),
      comentario: texto(f.Comentario),
      fecha: f.CreadoEn,
      oculta: Number(f.ComentarioOculto ?? 0) === 1,
      paciente: texto(f.Paciente) || "Paciente",
      psicologo: texto(f.Psicologo),
    }));
  },

  async cambiar(id: string, oculta: boolean) {
    const r = await conexion.execute(
      `UPDATE calificacionescita SET ComentarioOculto = ? WHERE CalificacionId = ?`,
      [oculta ? 1 : 0, id],
    );
    return (r.affectedRows ?? 0) > 0;
  },
};
