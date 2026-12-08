// =====================================================================
// cambio: ARCHIVO NUEVO — PQRS (Peticiones, Quejas, Reclamos y Sugerencias)
// Ley 1755 de 2015: hay 15 días hábiles para responder.
//  - Cualquier usuario con sesión (paciente, psicólogo, empresa) envía una
//    PQRS desde su perfil. Recibe un radicado (PQRS-2026-0001).
//  - El administrador la ve, la pone "En revisión" y la responde.
//  - Si es una solicitud de cita gratis, el admin puede darla desde ahí.
//  - Al responder, al usuario le llega la notificación con la respuesta.
// Tabla pqrs.
// =====================================================================
import { conexion } from "../conexion.ts";
import { avisarAdmins } from "../../Helpers/AvisosAdmin.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export const TIPOS_PQRS = ["Peticion", "Queja", "Reclamo", "Sugerencia", "CitaGratis"] as const;
export const NOMBRE_TIPO: Record<string, string> = {
  Peticion: "Petición", Queja: "Queja", Reclamo: "Reclamo", Sugerencia: "Sugerencia", CitaGratis: "Solicitud de cita gratis",
};

// Días hábiles (lunes a viernes) entre una fecha y hoy
function diasHabiles(desde: Date) {
  let n = 0;
  const d = new Date(desde);
  const hoy = new Date();
  while (d < hoy) {
    d.setDate(d.getDate() + 1);
    const dia = d.getDay();
    if (dia !== 0 && dia !== 6 && d <= hoy) n++;
  }
  return n;
}

const armar = (f: Fila) => ({
  id: texto(f.PqrsId),
  radicado: texto(f.Radicado),
  tipo: texto(f.Tipo),
  tipoTexto: NOMBRE_TIPO[texto(f.Tipo)] ?? texto(f.Tipo),
  asunto: texto(f.Asunto),
  descripcion: texto(f.Descripcion),
  estado: texto(f.Estado),
  respuesta: texto(f.Respuesta),
  creadoEn: f.CreadoEn,
  respondidoEn: f.RespondidoEn ?? null,
  diasHabiles: diasHabiles(new Date(String(f.CreadoEn))),
});

export const PqrsModel = {
  async mias(usuarioId: string) {
    const filas = await conexion.query(
      `SELECT * FROM pqrs WHERE UsuarioId = ? ORDER BY CreadoEn DESC LIMIT 50`, [usuarioId],
    ) as Fila[];
    return filas.map(armar);
  },

  async crear(usuarioId: string, d: { tipo: string; asunto: string; descripcion: string }): Promise<Resultado<{ radicado: string }>> {
    // máximo 5 PQRS abiertas por usuario (evita abuso)
    const [abiertas] = await conexion.query(
      `SELECT COUNT(*) AS n FROM pqrs WHERE UsuarioId = ? AND Estado <> 'Respondida'`, [usuarioId],
    ) as Fila[];
    if (Number(abiertas?.n ?? 0) >= 5) return { error: "Tienes 5 PQRS sin responder. Espera la respuesta antes de enviar otra.", status: 429 };

    const anio = new Date().getFullYear();
    const [ult] = await conexion.query(
      `SELECT COUNT(*) AS n FROM pqrs WHERE YEAR(CreadoEn) = ?`, [anio],
    ) as Fila[];
    const radicado = `PQRS-${anio}-${String(Number(ult?.n ?? 0) + 1).padStart(4, "0")}`;

    await conexion.execute(
      `INSERT INTO pqrs (PqrsId, Radicado, UsuarioId, Tipo, Asunto, Descripcion, Estado, CreadoEn)
       VALUES (UUID(), ?, ?, ?, ?, ?, 'Recibida', NOW())`,
      [radicado, usuarioId, d.tipo, d.asunto, d.descripcion],
    );
    const [u] = await conexion.query(`SELECT NombreCompleto, Rol FROM usuarios WHERE UsuarioId = ?`, [usuarioId]) as Fila[];
    avisarAdmins(
      `Nueva PQRS: ${NOMBRE_TIPO[d.tipo]}`,
      `${texto(u?.NombreCompleto)} (${texto(u?.Rol)}) envió la ${radicado}: "${d.asunto}". Hay 15 días hábiles para responder.`,
      "/Administrador/pqrs",
      { boton: "Ver PQRS", detalles: [["Radicado", radicado], ["Tipo", NOMBRE_TIPO[d.tipo]], ["Asunto", d.asunto]] },
    ).catch((e) => console.error("Aviso PQRS:", e));
    return { radicado };
  },

  // ---------------- administrador ----------------
  async todas() {
    const filas = await conexion.query(
      `SELECT p.*, u.NombreCompleto AS Usuario, u.Email, u.Rol
       FROM pqrs p JOIN usuarios u ON u.UsuarioId = p.UsuarioId
       ORDER BY (p.Estado = 'Respondida'), p.CreadoEn ASC
       LIMIT 300`,
    ) as Fila[];
    return filas.map((f) => ({
      ...armar(f),
      usuarioId: texto(f.UsuarioId),
      usuario: texto(f.Usuario),
      email: texto(f.Email),
      rol: texto(f.Rol),
    }));
  },

  async cambiar(adminId: string, id: string, d: { estado: "EnRevision" | "Respondida"; respuesta?: string }): Promise<Resultado<{ ok: true }>> {
    const [p] = await conexion.query(`SELECT UsuarioId, Radicado, Estado FROM pqrs WHERE PqrsId = ?`, [id]) as Fila[];
    if (!p) return { error: "PQRS no encontrada.", status: 404 };
    if (texto(p.Estado) === "Respondida") return { error: "Esta PQRS ya fue respondida.", status: 409 };
    if (d.estado === "Respondida" && (d.respuesta ?? "").length < 5) {
      return { error: "Escribe la respuesta (mínimo 5 caracteres).", status: 400 };
    }
    await conexion.execute(
      `UPDATE pqrs SET Estado = ?, Respuesta = COALESCE(?, Respuesta), RespondidoPorId = ?,
              RespondidoEn = IF(? = 'Respondida', NOW(), RespondidoEn)
       WHERE PqrsId = ?`,
      [d.estado, d.respuesta || null, adminId, d.estado, id],
    );
    const titulo = d.estado === "Respondida" ? `Respondimos tu ${texto(p.Radicado)}` : `Estamos revisando tu ${texto(p.Radicado)}`;
    const mensaje = d.estado === "Respondida"
      ? `Respuesta: ${d.respuesta}`
      : "Tu PQRS ya está en revisión. Te avisaremos cuando la respondamos.";
    await conexion.execute(
      `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
       VALUES (UUID(), ?, 'Sistema', ?, ?, 0, NOW())`,
      [texto(p.UsuarioId), titulo.slice(0, 200), mensaje.slice(0, 500)],
    ).catch(() => {});
    return { ok: true };
  },
};
