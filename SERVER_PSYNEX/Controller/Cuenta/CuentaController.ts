// =====================================================================
// cambio: ARCHIVO NUEVO — seguridad de la cuenta (cualquier rol con sesión)
//   PUT  /api/cuenta/password     { actual, nueva }       -> cambiar contraseña
//   POST /api/cuenta/desactivar   { password, motivo? }   -> desactivar mi cuenta
//
// Desactivar (Ley 1581 de 2012, Habeas Data): la cuenta queda inactiva, no
// puede iniciar sesión y deja de aparecer. No se puede si tiene citas
// próximas (primero hay que cancelarlas). El administrador recibe un aviso
// por si la persona además pide borrar sus datos.
// Ambas piden la contraseña actual y tienen límite de intentos.
// =====================================================================
import type { Context } from "../../Dependencies/dependencias.ts";
import { compare, hash, z } from "../../Dependencies/dependencias.ts";
import { conexion } from "../../Model/conexion.ts";
import { buscarPorId } from "../../Model/UsuarioModel.ts";
import { erroresZod, leerBody, responderError } from "../../Helpers/Peticion.ts";
import { limpiarFallos, minutosBloqueado, registrarFallo } from "../../Helpers/LimiteIntentos.ts";
import { avisarAdmins } from "../../Helpers/AvisosAdmin.ts";
import { enviarVerificacion, leerTokenVerificacion } from "../../Helpers/VerificarCorreo.ts";
import { ipDe } from "../../Helpers/LimiteIntentos.ts";
import { opcionesCookie } from "../../Helpers/Cookie.ts"; // cambio (despliegue)

const passwordSchema = z.object({
  actual: z.string().min(1, "Escribe tu contraseña actual").max(72),
  nueva: z.string()
    .min(8, "La nueva contraseña debe tener mínimo 8 caracteres")
    .max(72, "La nueva contraseña puede tener máximo 72 caracteres")
    .regex(/[A-Za-z]/, "La nueva contraseña debe tener al menos una letra")
    .regex(/\d/, "La nueva contraseña debe tener al menos un número"),
});

const desactivarSchema = z.object({
  password: z.string().min(1, "Escribe tu contraseña para confirmar").max(72),
  motivo: z.string().trim().max(300).optional(),
  // cambio: para ELIMINAR hay que escribir la palabra ELIMINAR
  confirmacion: z.string().trim().optional(),
});

// Verifica la contraseña actual con límite de intentos. Devuelve el usuario o null (ya respondió).
async function verificar(ctx: Context, password: string) {
  const id = String(ctx.state.usuarioId ?? "");
  const clave = `cuenta:${id}`;
  const espera = minutosBloqueado(clave);
  if (espera > 0) {
    responderError(ctx, 429, `Demasiados intentos. Espera ${espera} minuto(s).`);
    return null;
  }
  const usuario = await buscarPorId(id);
  if (!usuario) {
    responderError(ctx, 404, "Usuario no encontrado");
    return null;
  }
  if (!(await compare(password, usuario.PasswordHash))) {
    registrarFallo(clave);
    responderError(ctx, 400, "La contraseña actual no es correcta");
    return null;
  }
  limpiarFallos(clave);
  return usuario;
}

export const CuentaController = {
  // cambio: GET /api/cuenta/estado -> ¿el correo está verificado?
  async estado(ctx: Context) {
    const u = await buscarPorId(String(ctx.state.usuarioId ?? "")) as (Record<string, unknown> & { Email: string }) | null;
    if (!u) return responderError(ctx, 404, "Usuario no encontrado");
    ctx.response.body = { ok: true, email: u.Email, emailVerificado: Number(u.EmailVerificado ?? 1) === 1 };
  },

  // cambio: POST /api/cuenta/reenviar-verificacion (máximo 3 cada 15 minutos)
  async reenviarVerificacion(ctx: Context) {
    const id = String(ctx.state.usuarioId ?? "");
    const clave = `verificar:${id}`;
    if (minutosBloqueado(clave) > 0) return responderError(ctx, 429, "Ya te enviamos varios correos. Espera unos minutos.");
    registrarFallo(clave); registrarFallo(clave); // cuenta doble: 3 envíos llenan el límite de 5
    const u = await buscarPorId(id) as (Record<string, unknown> & { Email: string; NombreCompleto: string; UsuarioId: string }) | null;
    if (!u) return responderError(ctx, 404, "Usuario no encontrado");
    if (Number(u.EmailVerificado ?? 1) === 1) return responderError(ctx, 409, "Tu correo ya está verificado.");
    await enviarVerificacion(u.UsuarioId, u.Email, u.NombreCompleto, false);
    ctx.response.body = { ok: true };
  },

  // cambio: POST /api/auth/verificar-correo { token } (público: llega desde el correo)
  async verificarCorreo(ctx: Context) {
    const espera = minutosBloqueado(`verif-ip:${ipDe(ctx)}`);
    if (espera > 0) return responderError(ctx, 429, `Demasiados intentos. Espera ${espera} minuto(s).`);
    const body = (await leerBody(ctx)) as { token?: unknown } | null;
    const token = typeof body?.token === "string" ? body.token.slice(0, 2000) : "";
    const datos = token ? await leerTokenVerificacion(token) : null;
    if (!datos) {
      registrarFallo(`verif-ip:${ipDe(ctx)}`);
      return responderError(ctx, 400, "El enlace no es válido o ya venció. Pide uno nuevo en Mi perfil > Seguridad.");
    }
    // Solo si el correo no cambió desde que se envió el enlace
    const r = await conexion.execute(
      `UPDATE usuarios SET EmailVerificado = 1 WHERE UsuarioId = ? AND Email = ?`,
      [datos.usuarioId, datos.email],
    );
    if ((r.affectedRows ?? 0) === 0) return responderError(ctx, 400, "El enlace ya no corresponde a esta cuenta.");
    ctx.response.body = { ok: true };
  },

  async cambiarPassword(ctx: Context) {
    const v = passwordSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));
    if (v.data.actual === v.data.nueva) return responderError(ctx, 400, "La nueva contraseña debe ser diferente a la actual");

    const usuario = await verificar(ctx, v.data.actual);
    if (!usuario) return;

    // Al cambiar el hash, los enlaces de "recuperar contraseña" viejos dejan de servir
    await conexion.execute(`UPDATE usuarios SET PasswordHash = ? WHERE UsuarioId = ?`, [await hash(v.data.nueva), usuario.UsuarioId]);
    await conexion.execute(
      `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
       VALUES (UUID(), ?, 'Sistema', 'Cambiaste tu contraseña', 'Tu contraseña se cambió correctamente. Si no fuiste tú, recupérala de inmediato.', 0, NOW())`,
      [usuario.UsuarioId],
    ).catch(() => {});
    ctx.response.body = { ok: true };
  },

  async desactivar(ctx: Context) {
    const v = desactivarSchema.safeParse((await leerBody(ctx)) ?? {});
    if (!v.success) return responderError(ctx, 400, erroresZod(v.error));

    const usuario = await verificar(ctx, v.data.password);
    if (!usuario) return;
    if (usuario.Rol === "Admin") return responderError(ctx, 403, "Un administrador no puede eliminar su propia cuenta.");
    if ((v.data.confirmacion ?? "").toUpperCase() !== "ELIMINAR") {
      return responderError(ctx, 400, "Escribe la palabra ELIMINAR para confirmar.");
    }

    // No se puede desactivar con citas próximas (como paciente o como psicólogo)
    const [c] = await conexion.query(
      `SELECT COUNT(*) AS n FROM citas c
       WHERE c.Estado IN ('Pendiente', 'Confirmada') AND c.FechaHora >= NOW()
         AND (c.PacienteId IN (SELECT PerfiluId FROM perfilpaciente WHERE UsuarioId = ?)
              OR c.PsicologoId IN (SELECT PerfilId FROM perfilpsicologo WHERE UsuarioId = ?))`,
      [usuario.UsuarioId, usuario.UsuarioId],
    ) as { n: number }[];
    if (Number(c?.n ?? 0) > 0) {
      return responderError(ctx, 409, `Tienes ${c.n} cita(s) próxima(s). Cancélalas primero y luego elimina tu cuenta.`);
    }

    // cambio: psicólogo con pagos que Psynex aún no le ha transferido -> primero se le paga
    const [porCobrar] = await conexion.query(
      `SELECT COUNT(*) AS n FROM pagos p JOIN citas c ON c.CitaId = p.CitaId
       JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
       WHERE ps.UsuarioId = ? AND p.EstadoPago = 'Completado' AND p.EstadoTransferencia = 'Pendiente' AND p.MontoNeto > 0`,
      [usuario.UsuarioId],
    ) as { n: number }[];
    if (Number(porCobrar?.n ?? 0) > 0) {
      return responderError(ctx, 409, "Psynex todavía te debe transferir pagos. Espera la transferencia y luego elimina tu cuenta.");
    }

    // cambio: ELIMINAR LA CUENTA (Ley 1581 de 2012 — Habeas Data).
    // Se BORRAN los datos personales. Lo que la ley obliga a guardar (historia
    // clínica: citas, notas y resultados; y los pagos) queda ANÓNIMO, a nombre
    // de "Usuario eliminado", sin forma de saber quién era.
    // (antes) await conexion.execute(`UPDATE usuarios SET EstadoActivo = 0 WHERE UsuarioId = ?`, [usuario.UsuarioId]);
    const id = usuario.UsuarioId;
    const rol = usuario.Rol;
    await conexion.transaction(async (conn) => {
      await conn.execute(
        `UPDATE usuarios SET NombreCompleto = 'Usuario eliminado', Email = CONCAT('eliminado-', UsuarioId, '@psynex.invalid'),
                PasswordHash = ?, EstadoActivo = 0, EmailVerificado = 0
         WHERE UsuarioId = ?`,
        [await hash(crypto.randomUUID()), id],
      );
      await conn.execute(`UPDATE perfilpaciente SET Foto = NULL, Telefono = '', Genero = '', Ocupacion = '' WHERE UsuarioId = ?`, [id]);
      await conn.execute(
        `UPDATE perfilpsicologo SET Foto = NULL, Telefono = '', Biografia = '', Direccion = '', CitasVoluntariasMes = 0,
                ServicioVoluntario = 0, EstaVerificado = 0 WHERE UsuarioId = ?`, [id],
      );
      await conn.execute(
        `UPDATE perfilempresa SET Logo = '', Telefono = '', Direccion = '', SitioWeb = '', Descripcion = '' WHERE UsuarioId = ?`, [id],
      );
      await conn.execute(
        `UPDATE ofertaslaborales SET Estado = 'Cerrada' WHERE PerfileId IN (SELECT PerfileId FROM perfilempresa WHERE UsuarioId = ?)`, [id],
      );
      // datos personales que no hace falta guardar
      for (const sql of [
        `DELETE FROM registroemocional WHERE PacienteId = ?`,
        `DELETE FROM notificaciones WHERE UsuarioId = ?`,
        `DELETE FROM ajustesusuario WHERE UsuarioId = ?`,
        `DELETE FROM listaespera WHERE PacienteUsuarioId = ?`,
        // (el consentimiento informado NO se borra: es la prueba legal de que lo aceptó)
        `DELETE FROM cuentaspsicologo WHERE PerfilcId IN (SELECT PerfilId FROM perfilpsicologo WHERE UsuarioId = ?)`,
      ]) {
        await conn.execute(sql, [id]);
      }
    });
    // cambio (despliegue): se borra con las mismas opciones con que se creó
    // await ctx.cookies.delete("token");
    await ctx.cookies.delete("token", opcionesCookie());

    avisarAdmins(
      "Cuenta eliminada",
      `Un usuario (${rol}) eliminó su cuenta. Sus datos personales se borraron y su historia clínica y pagos quedaron anónimos.`,
      "/Administrador/usuarios",
      {
        boton: "Ver usuarios",
        // solo el rol y el motivo: los datos personales ya no se guardan
        detalles: [["Rol", rol], ["Motivo", v.data.motivo || "—"]],
      },
    ).catch((e) => console.error("Aviso cuenta eliminada:", e));

    ctx.response.body = { ok: true };
  },
};
