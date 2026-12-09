# Psynex — Backend (API REST)

API de la plataforma Psynex hecha con **Deno + Oak** y **MySQL / MariaDB**.
Proyecto SENA ADSO — Erika Daniela Bautista Vargas y Yudy Cristina Cogaria Perez.

## Requisitos
- Deno 2
- XAMPP con MySQL (MariaDB 10.4) y la base `psynex`

## Cómo correrlo
1. Copia `.env.example` como `.env` y llena los valores (nunca subas el `.env`).
2. Enciende MySQL en XAMPP.
3. Ejecuta:
   ```
   deno task dev     # servidor en http://localhost:8001 (se reinicia al guardar)
   deno task check   # revisa los tipos de TypeScript
   ```

## Estructura
| Carpeta | Para qué |
| --- | --- |
| `app.ts` | Arranca el servidor, CORS, encabezados de seguridad, rutas y tareas automáticas |
| `Routes/` | Direcciones de la API y sus protecciones (sesión y rol) |
| `Middlewares/` | `RequireAuth`, `RequiereRol`, `RequierePerfilPsicologo`, `SesionOpcional` |
| `Controller/` | Reciben la petición, validan y responden |
| `Validators/` | Esquemas Zod de cada formulario |
| `Model/` | Consultas SQL (siempre con `?`) |
| `Helpers/` | JWT, contraseñas, correos, Wompi, chat y videollamada en tiempo real, recordatorios, archivos |
| `uploads/` | Archivos subidos (privados, no se suben a Git) |

Camino de cada petición: **Ruta → Middlewares → Controlador → Validador (Zod) → Modelo → Base de datos**.

## Archivos que NO se suben a Git
`.env`, `api.rest`, `uploads/*`, `generarHash.ts`, `probarLogin.ts`, `psynex.sql`.
