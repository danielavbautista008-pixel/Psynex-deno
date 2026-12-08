// =====================================================================
// cambio: ARCHIVO NUEVO — límite de intentos fallidos (en memoria)
// Se usa en el login y al cambiar la contraseña: después de MAXIMO fallos
// en VENTANA_MIN minutos, esa clave (correo o IP) queda bloqueada hasta
// que pasen los minutos. Un acierto borra los fallos de ese correo.
// =====================================================================
const MAXIMO = 5;
const VENTANA_MS = 15 * 60 * 1000;
const fallos = new Map<string, number[]>();

const recientes = (clave: string) => {
  const ahora = Date.now();
  const lista = (fallos.get(clave) ?? []).filter((t) => ahora - t < VENTANA_MS);
  if (lista.length) fallos.set(clave, lista);
  else fallos.delete(clave);
  return lista;
};

// Minutos que faltan para poder intentar otra vez (0 = puede intentar)
export function minutosBloqueado(...claves: string[]): number {
  let espera = 0;
  for (const c of claves) {
    const lista = recientes(c);
    if (lista.length >= MAXIMO) {
      espera = Math.max(espera, Math.ceil((lista[0] + VENTANA_MS - Date.now()) / 60000));
    }
  }
  return espera;
}

export function registrarFallo(...claves: string[]) {
  for (const c of claves) {
    const lista = recientes(c);
    lista.push(Date.now());
    fallos.set(c, lista);
  }
}

export function limpiarFallos(...claves: string[]) {
  for (const c of claves) fallos.delete(c);
}

// IP de quien hace la petición (para no castigar solo por correo)
export function ipDe(ctx: { request: { ip: string; headers: Headers } }): string {
  return ctx.request.headers.get("x-forwarded-for")?.split(",")[0].trim() || ctx.request.ip || "desconocida";
}
