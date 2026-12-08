// =====================================================================
// cambio: ARCHIVO NUEVO — FONDO SOLIDARIO (RF-158 a RF-162)
//
//  RF-158  Una parte de la comisión de cada pago confirmado entra sola al
//          fondo (por defecto el 10 %, el administrador lo puede cambiar).
//          Se registra una sola vez por pago (PagoId único).
//  RF-159  El administrador consulta el saldo y los movimientos.
//  RF-160  Con el fondo se pagan las sesiones voluntarias/gratuitas: citas
//          COMPLETADAS de psicólogos voluntarios (o sin precio) que no
//          tienen pago. Al cubrirla, el psicólogo recibe el valor por sesión
//          (le aparece en Finanzas como "por transferir").
//  RF-162  Se registra cuánto cubrió el fondo en cada cita (CitaId único).
//
// Tablas: fondosolidario (nueva), configuracionplataforma, pagos, citas,
// perfilpsicologo, usuarios, notificaciones.
// =====================================================================
import { conexion } from "../conexion.ts";

type Fila = Record<string, unknown>;
type Resultado<T> = T | { error: string; status: number };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const num = (v: unknown) => Number(v ?? 0) || 0;

const POR_DEFECTO = { porcentaje: 10, valorSesion: 30000 };

async function leerConfig() {
  const filas = await conexion.query(
    `SELECT Clave, Valor FROM configuracionplataforma WHERE Clave IN ('FondoPorcentaje', 'FondoValorSesion')`,
  ) as Fila[];
  const v = (clave: string) => filas.find((f) => f.Clave === clave)?.Valor;
  const porcentaje = Number(v("FondoPorcentaje"));
  const valorSesion = Number(v("FondoValorSesion"));
  return {
    porcentaje: Number.isFinite(porcentaje) && porcentaje >= 0 && porcentaje <= 100 ? porcentaje : POR_DEFECTO.porcentaje,
    valorSesion: Number.isFinite(valorSesion) && valorSesion > 0 ? valorSesion : POR_DEFECTO.valorSesion,
  };
}

// Citas que el fondo puede cubrir: completadas, de psicólogo voluntario
// (o sin precio), sin ningún pago completado y sin cubrir todavía.
const CITAS_CUBRIBLES = `
  FROM citas c
  JOIN perfilpsicologo ps ON ps.PerfilId = c.PsicologoId
  JOIN usuarios ups ON ups.UsuarioId = ps.UsuarioId
  JOIN perfilpaciente pp ON pp.PerfiluId = c.PacienteId
  JOIN usuarios upa ON upa.UsuarioId = pp.UsuarioId
  WHERE c.Estado = 'Completada'
    -- cambio: la cita la regaló el psicólogo (citas voluntarias), o el psicólogo no cobra
    AND (c.EsVoluntaria = 1 OR ps.PrecioPorHora = 0)
    -- sin pago con dinero (el pago en $0 de la cita voluntaria no cuenta)
    AND NOT EXISTS (SELECT 1 FROM pagos p WHERE p.CitaId = c.CitaId AND p.EstadoPago = 'Completado'
                    AND (p.MontoTotal > 0 OR p.MontoNeto > 0))
    AND NOT EXISTS (SELECT 1 FROM fondosolidario f WHERE f.CitaId = c.CitaId)`;

export const FondoModel = {
  // RF-158: pasa al fondo la parte de las comisiones que falte (no repite pagos)
  async sincronizarAportes() {
    const { porcentaje } = await leerConfig();
    if (porcentaje <= 0) return 0;
    const r = await conexion.execute(
      `INSERT INTO fondosolidario (MovimientoId, Tipo, Monto, PagoId, CitaId, Descripcion, CreadoEn)
       SELECT UUID(), 'Aporte', ROUND(p.ComisionPsynex * ? / 100, 2), p.PagoId, NULL,
              CONCAT(?, '% de la comisión del pago ', COALESCE(p.ReferenciaPasarela, p.PagoId)), COALESCE(p.FechaPago, NOW())
       FROM pagos p
       WHERE p.EstadoPago = 'Completado' AND p.ComisionPsynex > 0
         AND NOT EXISTS (SELECT 1 FROM fondosolidario f WHERE f.PagoId = p.PagoId)`,
      [porcentaje, String(porcentaje)],
    );
    return r.affectedRows ?? 0;
  },

  async saldo() {
    const [s] = await conexion.query(
      `SELECT COALESCE(SUM(CASE WHEN Tipo = 'Aporte' THEN Monto ELSE 0 END), 0) AS Aportes,
              COALESCE(SUM(CASE WHEN Tipo = 'Uso' THEN Monto ELSE 0 END), 0) AS Usos,
              SUM(Tipo = 'Uso') AS SesionesCubiertas
       FROM fondosolidario`,
    ) as Fila[];
    const aportes = num(s?.Aportes), usos = num(s?.Usos);
    return { aportes, usos, saldo: aportes - usos, sesionesCubiertas: num(s?.SesionesCubiertas) };
  },

  // RF-159: panel del administrador
  async panel() {
    await this.sincronizarAportes();
    const config = await leerConfig();
    const resumen = await this.saldo();
    const movimientos = await conexion.query(
      `SELECT f.MovimientoId, f.Tipo, f.Monto, f.Descripcion, f.CreadoEn, f.CitaId
       FROM fondosolidario f
       ORDER BY f.CreadoEn DESC
       LIMIT 100`,
    ) as Fila[];
    const pendientes = await conexion.query(
      `SELECT c.CitaId, DATE_FORMAT(c.FechaHora, '%Y-%m-%d %H:%i') AS FechaHora,
              ups.NombreCompleto AS Psicologo, upa.NombreCompleto AS Paciente,
              CASE c.Formato WHEN 'Pareja' THEN COALESCE(NULLIF(ps.PrecioPareja, 0), ps.PrecioPorHora) WHEN 'Familiar' THEN COALESCE(NULLIF(ps.PrecioFamiliar, 0), ps.PrecioPorHora) ELSE ps.PrecioPorHora END AS PrecioPorHora -- cambio: se le paga la consulta COMPLETA (según el tipo de cita)
       ${CITAS_CUBRIBLES}
       ORDER BY c.FechaHora DESC
       LIMIT 100`,
    ) as Fila[];
    return {
      config,
      ...resumen,
      movimientos: movimientos.map((m) => ({
        id: texto(m.MovimientoId),
        tipo: texto(m.Tipo),
        monto: num(m.Monto),
        descripcion: texto(m.Descripcion),
        fecha: m.CreadoEn,
      })),
      pendientes: pendientes.map((c) => ({
        citaId: texto(c.CitaId),
        fechaHora: texto(c.FechaHora),
        psicologo: texto(c.Psicologo),
        paciente: texto(c.Paciente),
        // cambio: valor que se le paga = su precio completo (o el valor por defecto si no tiene precio)
        monto: num(c.PrecioPorHora) > 0 ? num(c.PrecioPorHora) : config.valorSesion,
      })),
    };
  },

  async guardarConfig(porcentaje: number, valorSesion: number) {
    for (const [clave, valor, desc] of [
      ["FondoPorcentaje", porcentaje, "Porcentaje de la comisión de cada pago que va al fondo solidario."],
      ["FondoValorSesion", valorSesion, "Valor que el fondo paga por sesión cuando el psicólogo no tiene precio (si tiene precio, se le paga completo)."],
    ] as const) {
      await conexion.execute(
        `INSERT INTO configuracionplataforma (ConfigId, Clave, Valor, Descripcion, ActualizadoEn)
         VALUES (UUID(), ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE Valor = VALUES(Valor), ActualizadoEn = NOW()`,
        [clave, String(valor), desc],
      );
    }
    return { ok: true as const };
  },

  // RF-160 y RF-162: cubrir una sesión voluntaria con el fondo
  async cubrirCita(citaId: string): Promise<Resultado<{ ok: true; monto: number }>> {
    await this.sincronizarAportes();
    const [c] = await conexion.query(
      `SELECT c.CitaId, ps.UsuarioId AS PsicologoUsuario, ups.NombreCompleto AS Psicologo,
              DATE_FORMAT(c.FechaHora, '%Y-%m-%d %H:%i') AS FechaHora,
              CASE c.Formato WHEN 'Pareja' THEN COALESCE(NULLIF(ps.PrecioPareja, 0), ps.PrecioPorHora) WHEN 'Familiar' THEN COALESCE(NULLIF(ps.PrecioFamiliar, 0), ps.PrecioPorHora) ELSE ps.PrecioPorHora END AS PrecioPorHora
       ${CITAS_CUBRIBLES} AND c.CitaId = ?
       LIMIT 1`,
      [citaId],
    ) as Fila[];
    if (!c) return { error: "Esa cita no se puede cubrir (no es voluntaria, ya está pagada o ya se cubrió).", status: 409 };

    // cambio: Psynex le paga al psicólogo la consulta COMPLETA (su precio, sin comisión
    // ni descuentos). Solo si no tiene precio se usa el valor por defecto de la configuración.
    const config = await leerConfig();
    const valorSesion = num(c.PrecioPorHora) > 0 ? num(c.PrecioPorHora) : config.valorSesion;
    const { saldo } = await this.saldo();
    if (saldo < valorSesion) {
      return { error: `El fondo no tiene saldo suficiente (hay $${Math.floor(saldo).toLocaleString("es-CO")} y la sesión vale $${valorSesion.toLocaleString("es-CO")}).`, status: 409 };
    }

    await conexion.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO fondosolidario (MovimientoId, Tipo, Monto, PagoId, CitaId, Descripcion, CreadoEn)
         VALUES (UUID(), 'Uso', ?, NULL, ?, ?, NOW())`,
        [valorSesion, citaId, `Sesión voluntaria de ${texto(c.Psicologo)} (${texto(c.FechaHora)})`],
      );
      // cambio: si la cita voluntaria ya tiene su pago en $0, ese mismo pago
      // pasa a tener el valor que reconoce el fondo (por transferir)
      const r = await conn.execute(
        `UPDATE pagos SET MontoNeto = ?, EstadoTransferencia = 'Pendiente',
                ReferenciaPasarela = CONCAT('FONDO-', LEFT(?, 8))
         WHERE CitaId = ? AND EstadoPago = 'Completado' AND MontoTotal = 0 AND MontoNeto = 0`,
        [valorSesion, citaId, citaId],
      );
      if ((r.affectedRows ?? 0) > 0) return;
      // El psicólogo recibe el valor: queda como pago completado, sin comisión, por transferir
      await conn.execute(
        `INSERT INTO pagos
           (PagoId, CitaId, CompraId, MetodoPagoId, Origen, MontoTotal, MontoAnticipo, MontoPendiente,
            PorcentajeComision, ComisionPsynex, MontoNeto, EsGratuita, EstadoPago, EstadoTransferencia,
            Pasarela, ReferenciaPasarela, TransaccionId, FechaPago, CreadoEn)
         VALUES (UUID(), ?, NULL, NULL, 'Individual', ?, ?, 0, 0, 0, ?, 1, 'Completado', 'Pendiente',
                 NULL, CONCAT('FONDO-', LEFT(?, 8)), NULL, NOW(), NOW())`, // la referencia FONDO- identifica que lo pagó el fondo
        [citaId, valorSesion, valorSesion, valorSesion, citaId],
      );
    });

    await conexion.execute(
      `INSERT INTO notificaciones (NotificacionId, UsuarioId, Tipo, Titulo, Mensaje, EstaLeida, FechaEnvio)
       VALUES (UUID(), ?, 'Sistema', 'El fondo solidario cubrió tu sesión', ?, 0, NOW())`,
      [texto(c.PsicologoUsuario), `Gracias por tu servicio voluntario. Psynex te paga la consulta completa ($${valorSesion.toLocaleString("es-CO")}, sin descuentos) por la sesión del ${texto(c.FechaHora)}. Lo verás en Finanzas.`],
    ).catch((e) => console.error("Notificación:", e));

    return { ok: true, monto: valorSesion };
  },
};
