import { conexion } from "../conexion.ts";
import { METODOS_WOMPI, metodoDesdeWompi } from "../../Helpers/Wompi.ts"; // cambio: conexión con Wompi
import type {
  ActualizarMetodoPagoInput,
  CrearMetodoPagoInput,
} from "../../Validators/Administrador/MetodosPagoValidator.ts";

// Resultado con error para el controlador: { error, status }
type Fallo = { error: string; status: number };

const ULTIMO_ACTIVO = "Debe quedar al menos un método de pago activo.";

type Fila = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);

export const MetodosPagoModel = {
  // ------------------------------------------------------------------
  // cambio: DINERO RECIBIDO POR CADA MÉTODO
  //  - Citas pagadas (tabla pagos, con el método que reportó Wompi).
  //  - Paquetes comprados (comprasplanes.MetodoPago guarda el código de Wompi).
  //  - Lo confirmado a mano por el administrador (modo manual) va aparte.
  // No cuenta citas pagadas con paquete o empresa (ese dinero ya entró
  // cuando se compró el paquete/plan) ni las citas gratis.
  // ------------------------------------------------------------------
  async dineroPorMetodo() {
    const citas = await conexion.query(
      `SELECT p.MetodoPagoId, COALESCE(p.Pasarela, '') AS Pasarela,
              COUNT(*) AS N, SUM(p.MontoTotal) AS Total,
              DATE_FORMAT(MAX(COALESCE(p.FechaPago, p.CreadoEn)), '%Y-%m-%d %H:%i') AS Ultimo
       FROM pagos p
       WHERE p.EstadoPago = 'Completado' AND p.MontoTotal > 0 AND p.EsGratuita = 0
         AND COALESCE(p.Origen, '') NOT IN ('Paquete', 'Empresarial')
       GROUP BY p.MetodoPagoId, COALESCE(p.Pasarela, '')`,
    ) as Fila[];
    const paquetes = await conexion.query(
      `SELECT COALESCE(MetodoPago, '') AS Codigo, COUNT(*) AS N, SUM(Precio) AS Total,
              DATE_FORMAT(MAX(COALESCE(FechaPago, CreadoEn)), '%Y-%m-%d %H:%i') AS Ultimo
       FROM comprasplanes
       WHERE Estado NOT IN ('Pendiente', 'Rechazado') AND FechaPago IS NOT NULL
       GROUP BY COALESCE(MetodoPago, '')`,
    ) as Fila[];
    const metodos = await conexion.query(`SELECT MetodoPagoId, Nombre FROM metodospago`) as Fila[];
    const idPorNombre = new Map(metodos.map((m) => [String(m.Nombre).toLowerCase(), String(m.MetodoPagoId)]));

    type Suma = { citas: number; totalCitas: number; paquetes: number; totalPaquetes: number; ultimo: string };
    const porMetodo = new Map<string, Suma>();
    const vacia = (): Suma => ({ citas: 0, totalCitas: 0, paquetes: 0, totalPaquetes: 0, ultimo: "" });
    const manual = vacia();
    const sinIdentificar = vacia();
    const mayor = (a: string, b: unknown) => (String(b ?? "") > a ? String(b ?? "") : a);

    for (const f of citas) {
      const destino = f.Pasarela === "Manual" ? manual
        : f.MetodoPagoId ? (porMetodo.get(String(f.MetodoPagoId)) ?? porMetodo.set(String(f.MetodoPagoId), vacia()).get(String(f.MetodoPagoId))!)
        : sinIdentificar;
      destino.citas += n(f.N); destino.totalCitas += n(f.Total); destino.ultimo = mayor(destino.ultimo, f.Ultimo);
    }
    for (const f of paquetes) {
      const codigo = String(f.Codigo);
      const id = idPorNombre.get((metodoDesdeWompi(codigo) ?? "").toLowerCase());
      const destino = codigo === "Manual" ? manual
        : id ? (porMetodo.get(id) ?? porMetodo.set(id, vacia()).get(id)!)
        : sinIdentificar;
      destino.paquetes += n(f.N); destino.totalPaquetes += n(f.Total); destino.ultimo = mayor(destino.ultimo, f.Ultimo);
    }
    return { porMetodo: Object.fromEntries(porMetodo), manual, sinIdentificar };
  },

  // cambio: crea en Psynex los métodos que Wompi tiene activos y todavía no existen
  // (quedan ACTIVOS). No borra ni cambia los que ya están.
  async sincronizarConWompi(codigos: string[]): Promise<string[]> {
    const creados: string[] = [];
    for (const codigo of codigos) {
      const nombre = METODOS_WOMPI[codigo];
      if (!nombre || await this.nombreRepetido(nombre)) continue;
      await conexion.execute(
        `INSERT INTO metodospago (MetodoPagoId, Nombre, Descripcion, EstadoActivo, CreadoEn)
         VALUES (?, ?, ?, 1, NOW())`,
        [crypto.randomUUID(), nombre, `Pago con Wompi (${codigo})`],
      );
      creados.push(nombre);
    }
    return creados;
  },

  async listar() {
    return await conexion.query(
      `SELECT MetodoPagoId, Nombre, Descripcion, EstadoActivo, CreadoEn
       FROM metodospago
       ORDER BY EstadoActivo DESC, Nombre ASC`,
    );
  },

  // Los que ve el paciente al pagar
  async listarActivos() {
    return await conexion.query(
      `SELECT MetodoPagoId, Nombre, Descripcion
       FROM metodospago
       WHERE EstadoActivo = 1
       ORDER BY Nombre ASC`,
    );
  },

  async buscarPorId(id: string) {
    const rows = await conexion.query(
      `SELECT * FROM metodospago WHERE MetodoPagoId = ? LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  // ¿Ya hay otro método con ese nombre? (sin importar mayúsculas)
  async nombreRepetido(nombre: string, menosId = "") {
    const [f] = await conexion.query(
      `SELECT 1 AS hay FROM metodospago WHERE LOWER(Nombre) = LOWER(?) AND MetodoPagoId <> ? LIMIT 1`,
      [nombre, menosId],
    );
    return Boolean(f);
  },

  async activos(): Promise<number> {
    const [f] = await conexion.query(`SELECT COUNT(*) AS n FROM metodospago WHERE EstadoActivo = 1`);
    return Number(f?.n ?? 0);
  },

  async crear(data: CrearMetodoPagoInput): Promise<{ id: string } | Fallo> {
    if (await this.nombreRepetido(data.nombre)) {
      return { error: "Ya existe un método con ese nombre.", status: 409 };
    }
    const id = crypto.randomUUID();
    await conexion.execute(
      `INSERT INTO metodospago (MetodoPagoId, Nombre, Descripcion, EstadoActivo, CreadoEn)
       VALUES (?, ?, ?, ?, NOW())`,
      [id, data.nombre, data.descripcion ?? null, data.estadoActivo ? 1 : 0],
    );
    return { id };
  },

  async actualizar(id: string, data: ActualizarMetodoPagoInput): Promise<{ ok: true } | Fallo> {
    const actual = await this.buscarPorId(id);
    if (!actual) return { error: "Método no encontrado", status: 404 };

    if (data.nombre !== undefined && await this.nombreRepetido(data.nombre, id)) {
      return { error: "Ya existe un método con ese nombre.", status: 409 };
    }
    // No se puede apagar el último método activo
    if (data.estadoActivo === false && Number(actual.EstadoActivo) === 1 && await this.activos() <= 1) {
      return { error: ULTIMO_ACTIVO, status: 409 };
    }

    const campos: string[] = [];
    const valores: unknown[] = [];
    if (data.nombre !== undefined) {
      campos.push("Nombre = ?");
      valores.push(data.nombre);
    }
    if (data.descripcion !== undefined) {
      campos.push("Descripcion = ?");
      valores.push(data.descripcion);
    }
    if (data.estadoActivo !== undefined) {
      campos.push("EstadoActivo = ?");
      valores.push(data.estadoActivo ? 1 : 0);
    }
    if (!campos.length) return { ok: true };

    valores.push(id);
    await conexion.execute(
      `UPDATE metodospago SET ${campos.join(", ")} WHERE MetodoPagoId = ?`,
      valores,
    );
    return { ok: true };
  },

  // No se borra: se desactiva (los pagos ya hechos conservan su método)
  async eliminar(id: string): Promise<{ ok: true } | Fallo> {
    return await this.actualizar(id, { estadoActivo: false });
  },
};
