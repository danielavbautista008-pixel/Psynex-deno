// =====================================================================
// cambio: ARCHIVO NUEVO — eliminar / retirar postulaciones, de forma segura.
//
//  - La EMPRESA elimina una postulación de SUS ofertas.
//  - El PSICÓLOGO retira SU propia postulación.
//
// Reglas (para no perder información):
//  - Si hay una entrevista PROGRAMADA, primero hay que cancelarla.
//  - Si ya hubo una entrevista REALIZADA, no se elimina: así se conserva
//    la calificación de la empresa. La empresa puede rechazarla.
//  - A la otra parte le llega una notificación.
// Tablas: postulaciones, ofertaslaborales, perfilempresa, usuarios,
// entrevistas, notificaciones.
// =====================================================================
import { conexion } from "../conexion.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

async function notificar(usuarioId: string, titulo: string, mensaje: string) {
  await conexion.execute(
    `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
     VALUES (?, ?, 'Sistema', ?, ?, 0, NOW())`,
    [crypto.randomUUID(), usuarioId, titulo.slice(0, 200), mensaje.slice(0, 500)],
  ).catch((e) => console.error("Notificación:", e));
}

// ¿Tiene entrevistas que impidan borrarla? (si la tabla no existe, no)
async function bloqueoPorEntrevista(postulacionId: string): Promise<string | null> {
  const [e] = await conexion.query(
    `SELECT SUM(Estado = 'Programada') AS Programadas, SUM(Estado = 'Realizada') AS Realizadas
     FROM entrevistas WHERE PostulacionId = ?`,
    [postulacionId],
  ).catch(() => []) as Fila[];
  if (Number(e?.Programadas ?? 0) > 0) {
    return "Esta postulación tiene una entrevista programada. Cancélala primero en Entrevistas.";
  }
  if (Number(e?.Realizadas ?? 0) > 0) {
    return "Esta postulación ya tuvo una entrevista, por eso no se puede eliminar (se conserva el historial).";
  }
  return null;
}

export const GestionPostulacionesModel = {
  // ------------------------------------------------------------------
  // EMPRESA: eliminar una postulación de una de SUS ofertas
  // ------------------------------------------------------------------
  async eliminarEmpresa(empresaUsuarioId: string, postulacionId: string): Promise<Resultado<{ ok: true }>> {
    const [p] = await conexion.query(
      `SELECT po.UsuarioId, po.Estado, o.Titulo, pe.NombreEmpresa
       FROM postulaciones po
       JOIN ofertaslaborales o ON o.OfertaId = po.OfertaId
       JOIN perfilempresa pe ON pe.PerfileId = o.PerfileId
       WHERE po.PostulacionId = ? AND pe.UsuarioId = ? LIMIT 1`,
      [postulacionId, empresaUsuarioId],
    ) as Fila[];
    if (!p) return { error: "Postulación no encontrada.", status: 404 };

    const bloqueo = await bloqueoPorEntrevista(postulacionId);
    if (bloqueo) return { error: bloqueo, status: 409 };

    await conexion.execute(`DELETE FROM postulaciones WHERE PostulacionId = ?`, [postulacionId]);

    // Si el psicólogo todavía esperaba respuesta, se le avisa
    if (texto(p.Estado) !== "Rechazado") {
      await notificar(
        texto(p.UsuarioId),
        "Tu postulación fue cerrada",
        `${texto(p.NombreEmpresa)} cerró tu postulación a "${texto(p.Titulo)}". Puedes seguir buscando ofertas en Psynex.`,
      );
    }
    return { ok: true };
  },

  // ------------------------------------------------------------------
  // PSICÓLOGO: retirar SU postulación
  // ------------------------------------------------------------------
  async retirarPsicologo(usuarioId: string, postulacionId: string): Promise<Resultado<{ ok: true }>> {
    const [p] = await conexion.query(
      `SELECT po.Estado, o.Titulo, pe.UsuarioId AS EmpresaUsuario, u.NombreCompleto
       FROM postulaciones po
       JOIN ofertaslaborales o ON o.OfertaId = po.OfertaId
       JOIN perfilempresa pe ON pe.PerfileId = o.PerfileId
       JOIN usuarios u ON u.UsuarioId = po.UsuarioId
       WHERE po.PostulacionId = ? AND po.UsuarioId = ? LIMIT 1`,
      [postulacionId, usuarioId],
    ) as Fila[];
    if (!p) return { error: "Postulación no encontrada.", status: 404 };

    const bloqueo = await bloqueoPorEntrevista(postulacionId);
    if (bloqueo) {
      return {
        error: bloqueo.includes("programada")
          ? "Tienes una entrevista programada para esta oferta. Cancélala primero en Mis entrevistas."
          : bloqueo,
        status: 409,
      };
    }

    await conexion.execute(`DELETE FROM postulaciones WHERE PostulacionId = ?`, [postulacionId]);
    await notificar(
      texto(p.EmpresaUsuario),
      "Un psicólogo retiró su postulación",
      `${texto(p.NombreCompleto)} retiró su postulación a "${texto(p.Titulo)}".`,
    );
    return { ok: true };
  },
};
