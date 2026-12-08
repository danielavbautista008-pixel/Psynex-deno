// =====================================================================
// cambio: ARCHIVO NUEVO — VERIFICAR EL CORREO al registrarse
// Token firmado (JWT) con una clave DISTINTA a la de la sesión y a la de
// "recuperar contraseña"; dura 7 días. No se guarda en la base de datos.
// Columna usuarios.EmailVerificado (1 = verificado). Las cuentas que ya
// existían quedan verificadas; las nuevas empiezan en 0.
// No bloquea el uso de la app (así las cuentas de prueba siguen sirviendo):
// solo recuerda verificar y lo muestra en Seguridad.
// =====================================================================
import { create, getNumericDate, verify } from "../Dependencies/dependencias.ts";
import { generateKey } from "./CriptoKey.ts";
import { conexion } from "../Model/conexion.ts";
import { EmailService } from "./EmailService.ts";

const base = Deno.env.get("MY_SECRET_KEY");
if (!base) throw new Error("Falta la variable de entorno MY_SECRET_KEY");
const clave = await generateKey(`${base}:verificar-correo`);

const crearToken = async (usuarioId: string, email: string) =>
  await create({ alg: "HS256", typ: "JWT" }, { sub: usuarioId, em: email, uso: "verificar", exp: getNumericDate(7 * 24 * 3600) }, clave);

export async function leerTokenVerificacion(token: string) {
  try {
    const p = await verify(token, clave);
    if (p.uso !== "verificar" || typeof p.sub !== "string" || typeof p.em !== "string") return null;
    return { usuarioId: p.sub, email: p.em };
  } catch {
    return null;
  }
}

// Marca la cuenta como "sin verificar", manda el correo y deja una notificación.
// Nunca lanza error (si falla, el registro sigue normal).
export async function enviarVerificacion(usuarioId: string, email: string, nombre: string, nueva = true) {
  try {
    if (nueva) await conexion.execute(`UPDATE usuarios SET EmailVerificado = 0 WHERE UsuarioId = ?`, [usuarioId]);
    const frontend = Deno.env.get("FRONTEND_URL") ?? "http://localhost:4321";
    const token = await crearToken(usuarioId, email);
    await EmailService.enviarVerificacionCorreo({
      to: email,
      nombre,
      enlace: `${frontend}/verificar?token=${encodeURIComponent(token)}`,
    });
    if (nueva) {
      await conexion.execute(
        `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
         VALUES (UUID(), ?, 'Sistema', 'Verifica tu correo', 'Te enviamos un enlace a tu correo para confirmar que es tuyo. Si no te llegó, pídelo otra vez en Mi perfil > Seguridad.', 0, NOW())`,
        [usuarioId],
      );
    }
  } catch (e) {
    console.error("Verificación de correo:", e);
  }
}
