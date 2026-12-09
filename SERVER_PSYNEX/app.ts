import { Application, oakCors } from "./Dependencies/dependencias.ts";

// ----------------------------- Rutas compartidas -----------------------------
import authRoutes from "./Routes/AuthRoutes.ts";
import NotificacionesRouter from "./Routes/NotificacionesRoutes.ts";

// ------------------------------- Administrador -------------------------------
import usuarioRoutes from "./Routes/Administrador/UsuarioRoutes.ts";
import CuestionariosRouter from "./Routes/Administrador/CuestionariosRoutes.ts";
import EstadisticasRoutes from "./Routes/Administrador/EstadisticasRoutes.ts";
import CitasRouter from "./Routes/Administrador/CitasRoutes.ts";
import PsicologosRouter from "./Routes/Administrador/PsicologosRoutes.ts";
import EmpresasRouter from "./Routes/Administrador/EmpresasRoutes.ts";
import BlogRouter from "./Routes/Administrador/BlogRoutes.ts";
import MetodosPagoRouter from "./Routes/Administrador/MetodosPagoRoutes.ts";
import FinanzasRouter from "./Routes/Administrador/FinanzasRoutes.ts";
import PlanesRouter from "./Routes/Administrador/PlanesRoutes.ts";
import ConfiguracionRouter from "./Routes/Administrador/ConfiguracionRoutes.ts";

// --------------------------------- Psicólogo ---------------------------------
import CitasPsicologoRoutes from "./Routes/Psicologo/CitasPsicologoRoutes.ts";
import PerfilPsicologoRoutes from "./Routes/Psicologo/PerfilPsicologoRoutes.ts";
import PacientesPsicologoRoutes from "./Routes/Psicologo/PacientesPsicologoRoutes.ts";
import AgendaPsicologoRoutes from "./Routes/Psicologo/AgendaPsicologoRoutes.ts";
import AlertasPsicologoRoutes from "./Routes/Psicologo/AlertasPsicologoRoutes.ts";
import CuestionariosPsicologoRoutes from "./Routes/Psicologo/CuestionariosPsicologoRoutes.ts";
import FinanzasPsicologoRoutes from "./Routes/Psicologo/FinanzasPsicologoRoutes.ts";
import OfertasPsicologoRoutes from "./Routes/Psicologo/OfertasPsicologoRoutes.ts";

// ------------------------- Explorar (rutas públicas) -------------------------
import ExplorarRoutes from "./Routes/Explorar/ExplorarRoutes.ts";

// ----------------------- Chat (psicólogo – paciente) -----------------------
import ChatRoutes from "./Routes/Chat/ChatRoutes.ts";
// ----------------------- Sala de videollamada -----------------------
import SalaRoutes from "./Routes/Sala/SalaRoutes.ts";
// ----------------------- Beneficio empresarial -----------------------
import BeneficioRoutes from "./Routes/Beneficio/BeneficioRoutes.ts";
// ----------------------- Paciente: cuestionarios asignados (cambio: nuevo) -----------------------
import CuestionariosPacienteRoutes from "./Routes/Paciente/CuestionariosPacienteRoutes.ts";
// ----------------------- Paciente: mi perfil (cambio: nuevo) -----------------------
import PerfilPacienteRoutes from "./Routes/Paciente/PerfilPacienteRoutes.ts";
// ----------------------- Paciente: beneficio de la empresa (cambio: nuevo) -----------------------
import BeneficioPacienteRoutes from "./Routes/Paciente/BeneficioPacienteRoutes.ts";
// ----------------------- Paciente: inicio, registro diario, cancelar y calificar citas (cambio: nuevo) -----------------------
import PanelPacienteRoutes from "./Routes/Paciente/PanelPacienteRoutes.ts";
// ----------------------- Empresa: perfil, inicio, ofertas y favoritos (carpeta empresa.e) -----------------------
import PanelEmpresaRoutes from "./Routes/empresa.e/PanelEmpresaRoutes.ts";
// ----------------------- Recordatorios automáticos de citas (cambio: nuevo) -----------------------
import { iniciarRecordatorios } from "./Helpers/Recordatorios.ts";
// ----------------------- Empresa: postulaciones (cambio: nuevo) -----------------------
import PostulacionesEmpresaRoutes from "./Routes/Empresa/PostulacionesEmpresaRoutes.ts";
// ----------------------- Pagos del paciente con Wompi (cambio: nuevo) -----------------------
import PagosWompiRoutes from "./Routes/Pagos/PagosWompiRoutes.ts";
// ----------------------- Administrador: campanita de tareas pendientes (cambio: nuevo) -----------------------
import PendientesAdminRoutes from "./Routes/Administrador/PendientesAdminRoutes.ts";
// ----------------------- Entrevistas empresa <-> psicólogo (cambio: nuevo) -----------------------
import EntrevistasRoutes from "./Routes/Entrevistas/EntrevistasRoutes.ts";
// Eliminar (empresa) y retirar (psicólogo) postulaciones (cambio: nuevo)
import GestionPostulacionesRoutes from "./Routes/Postulaciones/GestionPostulacionesRoutes.ts";
// Reagendar citas (cambio: nuevo)
import ReagendarRoutes from "./Routes/Citas/ReagendarRoutes.ts";
// Color y modo oscuro guardados en el perfil (cambio: nuevo)
import TemaRoutes from "./Routes/Ajustes/TemaRoutes.ts";
// Fondo solidario (cambio: nuevo)
import FondoRoutes from "./Routes/Fondo/FondoRoutes.ts";
// Citas voluntarias (cambio: nuevo)
import VoluntariadoRoutes from "./Routes/Voluntariado/VoluntariadoRoutes.ts";
// Cuenta: cambiar contraseña y desactivar (cambio: nuevo)
import CuentaRoutes from "./Routes/Cuenta/CuentaRoutes.ts";
// El paciente pide cambiar la fecha de su cita (cambio: nuevo)
import SolicitudReagendarRoutes from "./Routes/Citas/SolicitudReagendarRoutes.ts";
// Moderar reseñas (cambio: nuevo)
import ResenasRoutes from "./Routes/Administrador/ResenasRoutes.ts";
// Citas solidarias (cambio: nuevo)
import SolidariaRoutes from "./Routes/Solidaria/SolidariaRoutes.ts";
// PQRS (cambio: nuevo)
import PqrsRoutes from "./Routes/Pqrs/PqrsRoutes.ts";

const PUERTO = Number(Deno.env.get("PORT") ?? 8001);
const FRONTEND_URL = Deno.env.get("FRONTEND_URL") ?? "http://localhost:4321";

// cambio (despliegue): proxy: true = confía en los encabezados X-Forwarded-* del
// balanceador (Render) y del frontend que reenvía /api. Así Oak sabe que la
// conexión original fue https y deja poner la cookie "secure".
// const app = new Application();
const app = new Application({ proxy: true });

// cambio (merge con main): se deja una sola configuración de CORS con FRONTEND_URL del .env
// (main tenía origin: "http://localhost:4321", que es el mismo valor por defecto)
app.use(oakCors({
    origin: FRONTEND_URL,  // el origen de tu frontend (Astro), desde el .env
    credentials: true,     // necesario para que viajen las cookies
}));

// cambio: cabeceras de seguridad en todas las respuestas del API
app.use(async (ctx, next) => {
  await next();
  ctx.response.headers.set("X-Content-Type-Options", "nosniff");   // el navegador no adivina tipos de archivo
  ctx.response.headers.set("X-Frame-Options", "DENY");             // nadie puede meter el API en un iframe
  ctx.response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
});

// Manejo de errores global: si algo lanza una excepción, responde 500 en JSON
// en vez de dejar la petición colgada.
app.use(async (ctx, next) => {
  try {
    await next();
  } catch (error) {
    console.error("Error no controlado:", error);
    ctx.response.status = 500;
    ctx.response.body = { ok: false, mensaje: "Error interno del servidor" };
  }
});

// cambio (merge con main): se unieron las dos listas de rutas; las de Empresa
// que subió main (perfil, ofertas, postulaciones, notificaciones, favoritos) quedan abajo
const routes = [
    // Compartidas
    authRoutes, NotificacionesRouter,
    // Administrador
    usuarioRoutes, CuestionariosRouter, EstadisticasRoutes, CitasRouter, PsicologosRouter,
    EmpresasRouter, BlogRouter, MetodosPagoRouter, FinanzasRouter, PlanesRouter, ConfiguracionRouter,
    // Psicólogo
    CitasPsicologoRoutes, PerfilPsicologoRoutes, PacientesPsicologoRoutes, AgendaPsicologoRoutes,
    AlertasPsicologoRoutes, CuestionariosPsicologoRoutes, FinanzasPsicologoRoutes, OfertasPsicologoRoutes,
    // Explorar (público)
    ExplorarRoutes,
    // Chat (psicólogo – paciente)
    ChatRoutes,
    // Sala de videollamada (WebRTC)
    SalaRoutes,
    // Beneficio empresarial (planes para trabajadores)
    BeneficioRoutes,
    // Paciente: cuestionarios que le asignaron (cambio: nuevo, solo lectura)
    CuestionariosPacienteRoutes,
    // Paciente: mi perfil con foto (cambio: nuevo)
    PerfilPacienteRoutes,
    // Paciente: código de su empresa y sesiones cubiertas (cambio: nuevo)
    BeneficioPacienteRoutes,
    // Paciente: inicio, registro diario, cancelar y calificar citas (cambio: nuevo)
    PanelPacienteRoutes,
    // Empresa: perfil, inicio, ofertas y favoritos (carpeta empresa.e)
    PanelEmpresaRoutes,
    // Empresa: ver postulaciones a sus ofertas (cambio: nuevo, solo lectura)
    PostulacionesEmpresaRoutes,
    // Pagos del paciente: citas y paquetes con Wompi (cambio: nuevo)
    PagosWompiRoutes,
    // Administrador: tareas pendientes para su campanita (cambio: nuevo)
    PendientesAdminRoutes,
    // Entrevistas de empresa a psicólogo y calificación de la empresa (cambio: nuevo)
    EntrevistasRoutes,
    // Eliminar / retirar postulaciones (cambio: nuevo)
    GestionPostulacionesRoutes,
    // Reagendar citas (cambio: nuevo)
    ReagendarRoutes,
    // Color y modo oscuro del usuario (cambio: nuevo)
    TemaRoutes,
    // Fondo solidario (cambio: nuevo)
    FondoRoutes,
    // Citas voluntarias (cambio: nuevo)
    VoluntariadoRoutes,
    // Cuenta: cambiar contraseña y desactivar (cambio: nuevo)
    CuentaRoutes,
    // El paciente pide cambiar la fecha de su cita (cambio: nuevo)
    SolicitudReagendarRoutes,
    // Moderar reseñas (cambio: nuevo)
    ResenasRoutes,
    // Citas solidarias (cambio: nuevo)
    SolidariaRoutes,
    // PQRS (cambio: nuevo)
    PqrsRoutes,
    // cambio: se eliminaron las rutas antiguas de empresa (/api/perfilempresa, /api/ofertas,
    // /api/postulaciones, /api/favoritos, /notificaciones). Ninguna vista las usaba:
    // la empresa trabaja con /api/empresa/... (empresa.e).
];
routes.forEach((router) => {
  app.use(router.routes());
  app.use(router.allowedMethods());
});

// cambio: revisa cada 15 minutos las citas de las próximas 24 horas y manda los recordatorios
iniciarRecordatorios();

// cambio (merge con main): main tenía el puerto fijo 8001; se usa PUERTO (8001 por defecto)
console.log(`Servidor corriendo por el puerto ${PUERTO}`);
await app.listen({ port: PUERTO });
