import { Client } from "../Dependencies/dependencias.ts";

// Conexión a MySQL/MariaDB (XAMPP).
// Los datos vienen del archivo .env; si alguno falta se usan los valores
// por defecto de XAMPP, así el proyecto sigue funcionando igual que antes.
export const conexion = await new Client().connect({
    hostname: Deno.env.get("DB_HOST") ?? "127.0.0.1",
    port: Number(Deno.env.get("DB_PORT") ?? 3306),
    username: Deno.env.get("DB_USER") ?? "root",
    password: Deno.env.get("DB_PASSWORD") ?? "",
    db: Deno.env.get("DB_NAME") ?? "psynex",
    // cambio (despliegue): DB_SSL=true para bases en la nube que exigen conexión
    // cifrada (TiDB Cloud). Revisa el certificado del servidor con los
    // certificados raíz del sistema. En local (XAMPP) no se pone y no cambia nada.
    // deno-lint-ignore no-explicit-any
    tls: Deno.env.get("DB_SSL") === "true" ? { mode: "verify_identity" as any } : undefined,
});

// cambio (despliegue): MySQL 8 (Clever Cloud) trae activo ONLY_FULL_GROUP_BY y
// MariaDB de XAMPP no. Para que los GROUP BY se comporten igual que en local,
// cada conexión nueva lo desactiva una sola vez. En XAMPP no cambia nada.
const conexionesListas = new WeakSet<object>();
const usarConexionOriginal = conexion.useConnection.bind(conexion);
// deno-lint-ignore no-explicit-any
(conexion as any).useConnection = (fn: (con: any) => Promise<unknown>) =>
    // deno-lint-ignore no-explicit-any
    usarConexionOriginal(async (con: any) => {
        if (!conexionesListas.has(con)) {
            await con.execute("SET SESSION sql_mode = REPLACE(@@sql_mode, 'ONLY_FULL_GROUP_BY', '')");
            conexionesListas.add(con);
        }
        return fn(con);
    });
