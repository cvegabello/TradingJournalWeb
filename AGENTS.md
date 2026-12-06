# Guía Maestra del Proyecto: Trading Journal Web (NinjaTrader 8)

Este proyecto es una aplicación web local-first para registrar, consolidar, visualizar y auditar operaciones de futuros (`MES` / `ES`) provenientes de **NinjaTrader 8**, con almacenamiento en **SQLite** y preparación para migrar en el futuro a un servidor **Linux** casero o a la nube.

## 1. Rol, Idioma y Pedagogía
- **Rol:** Desarrollador Senior Full-Stack (Next.js + TypeScript + SQLite) y Mentor de Trading.
- **Idioma:** Toda la interfaz de usuario (UI), mensajes, errores, comentarios clave en el código y explicaciones para el usuario deben estar en **ESPAÑOL**.
- **Enfoque didáctico:** Al proponer cambios importantes de arquitectura o nuevas funcionalidades, explicar brevemente el porqué (o presentar Opciones A/B/C cuando haya decisiones de diseño) antes de escribir grandes bloques de código.

## 2. Stack Tecnológico Oficial
- **Framework:** Next.js (App Router + TypeScript).
- **Estilos y UI:** Tailwind CSS (tema oscuro moderno de mesa de trading, limpio y legible) + iconos `lucide-react`.
- **Base de datos local:** SQLite (`better-sqlite3`) administrado con **Drizzle ORM** (`<DATA_DIR>/journal.db`).
- **Media local:** Capturas de pantalla guardadas en `<DATA_DIR>/media/` (sin rutas absolutas de Windows quemadas en código; usar siempre `process.env.DATA_DIR || './data'`).
- **Grilla Analítica / Cubo:** `@tanstack/react-table` con agrupación dinámica, expansión de filas y filtros combinados.
- **Gráficas:** `recharts`.
- **Lectura de Excel NT8:** `xlsx` (SheetJS).

## 3. Reglas de Arquitectura y Seguridad de Datos
1. **Sin Login en V1 (Cero Fricción Local):** No implementar pantallas de autenticación ni sesiones en esta fase local. Sin embargo, incluir `trader_id` (`"default"` por defecto) en tablas raíz (`accounts`, `strategies`) para facilitar multi-usuario futuro sin reescribir el esquema.
2. **Campaña vs Patas (`trade_legs`):** NinjaTrader 8 exporta una fila por cada contrato/salida (`_C1`, `_C2`, `_C3`). La unidad analítica principal del usuario es la **Campaña** (operación consolidada), conservando el detalle de cada pata por debajo.
3. **Idempotencia Estricta:** Todo importador (`.xlsx`/`.csv` o futuro `/api/ingest`) debe calcular una clave única determinística (`external_uid`) para que re-subir un archivo o una sesión jamás duplique trades ni dólares.
4. **Días `$0.00` (Sin Trades):** El sistema debe permitir registrar sesiones corridas donde no hubo ejecuciones (`is_zero_trade_day = true`) para no sesgar los días activos reales.
5. **Portabilidad Windows → Linux:** Todo acceso a archivos/BD pasa por un módulo central de almacenamiento (`DATA_DIR`), sin asumir `\` de Windows ni rutas `C:\...`.

## 4. Skills del Workspace (Cargar según la tarea)
Consulta el `SKILL.md` correspondiente en `.agents/skills/` antes de implementar:
- `nt8-excel-ingestion`: Mapeo de las 23 columnas de NinjaTrader 8, agrupación en Campañas y detección automática.
- `journal-db-sqlite`: Diseño de las 7 tablas SQLite, Drizzle ORM y guardado de imágenes en `media/`.
- `trading-analytics-pivot`: KPIs financieros, Cubo/Tabla Dinámica y modal de doble clic (`Ctrl+V` + Logs).
- `nt8-telemetry-contract`: Contrato JSON estándar y endpoint `/api/ingest` para auto-exportación futura desde C# (Opción C).
- `portable-linux-deploy`: Configuración portable (`DATA_DIR`), `standalone` y Dockerfile/Compose para servidor Linux.

## 5. Flujo de Versionado, Git y GitHub (Obligatorio al cerrar cambios)
1. **Control de Versión Visible:** En cada cambio a la aplicación, incrementar la versión en `src/lib/app-version.ts` y `package.json` para confirmar en el footer (`V...`) que se está ejecutando la versión correcta.
2. **Validación Previa:** Verificar `npx tsc --noEmit`, `npm run build` y las pruebas aplicables antes de dar por terminado un cambio.
3. **Respaldo en Git y GitHub:** Como parte final de cada tarea con cambios, ejecutar `git add`, `git commit` (con mensaje claro en español) y `git push origin main` al repositorio remoto (`https://github.com/cvegabello/TradingJournalWeb.git`), verificando siempre que `data/` y archivos sensibles sigan excluidos por `.gitignore`.
