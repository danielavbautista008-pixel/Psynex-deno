// =====================================================================
// cambio (despliegue): ARCHIVO NUEVO — opciones de la cookie de sesión "token".
// Se usan igual al ponerla (login) y al borrarla (logout); si no coinciden,
// el navegador no la borra.
//
//  - Local (http://localhost): sameSite "lax", sin secure. Igual que antes.
//  - Render (FRONTEND_URL con https): secure = true (solo viaja cifrada).
//  - COOKIE_SAMESITE=none  -> solo si el frontend llama al backend DIRECTO
//    desde otra dirección (otro sitio). Con el proxy de server.mjs
//    (PUBLIC_MISMO_ORIGEN=true) se deja en "lax", que es más seguro.
// =====================================================================
type SameSite = "lax" | "strict" | "none";

export function opcionesCookie() {
    const https = (Deno.env.get("FRONTEND_URL") ?? "").startsWith("https://");
    const pedido = (Deno.env.get("COOKIE_SAMESITE") ?? "lax").toLowerCase() as SameSite;
    // "none" sin https lo rechaza el navegador: en ese caso se queda en "lax"
    const sameSite: SameSite = pedido === "none" && !https ? "lax" : pedido;
    return {
        httpOnly: true,    // JavaScript del navegador no puede leerla
        sameSite,
        path: "/",
        secure: https,
    };
}
