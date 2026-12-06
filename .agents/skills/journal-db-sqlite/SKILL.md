---
name: journal-db-sqlite
description: >-
  Use this skill when designing, migrating, or querying the local SQLite database
  schema with Drizzle ORM or managing uploaded screenshot files in the local media
  directory.
---

# Base de Datos SQLite y Almacenamiento Local

Este skill define el modelo relacional de 7 tablas, la capa de acceso a datos con Drizzle ORM (`better-sqlite3`) y la gestión de archivos multimedia locales.

## 1. Rutas Portables (Obligatorio)
Nunca usar rutas fijas como `C:\...` en el código de la aplicación:
- Base de datos y archivos viven bajo `DATA_DIR = path.resolve(process.env.DATA_DIR || './data')`.
- SQLite DB: `path.join(DATA_DIR, 'journal.db')` (con `WAL` mode habilitado para mejor concurrencia y velocidad).
- Imágenes adjuntas: `path.join(DATA_DIR, 'media')`, organizadas por año/mes (`YYYY-MM/uuid.png`).
- Crear automáticamente `DATA_DIR` y `media/` al arrancar si no existen.

## 2. Esquema Oficial (7 Tablas)
1. **`accounts`**:
   - `id` (PK), `trader_id` (text default `'default'`), `name` (unique por trader, ej. `Playback101`), `account_type` (`PLAYBACK` | `SIM` | `PROP` | `LIVE`), `initial_balance` (real), `notes` (text), `created_at`.
2. **`strategies`**:
   - `id` (PK), `trader_id` (text default `'default'`), `code_name` (unique por trader, ej. `Tick610_CascadaVegaES`), `display_name`, `description`, `created_at`.
3. **`strategy_versions`**:
   - `id` (PK), `strategy_id` (FK -> `strategies.id`), `version_tag` (ej. `9.0`, `5.4`), `is_active` (boolean), `default_params_json` (text/JSON), `changelog` (text), `created_at`.
4. **`sessions`**:
   - `id` (PK), `account_id` (FK), `strategy_version_id` (FK), `session_date` (`YYYY-MM-DD`), `instrument` (ej. `MES 12-26`), `environment` (`PLAYBACK` | `SIM` | `LIVE` | `BACKTEST`), `parameters_json` (text/JSON), `is_zero_trade_day` (boolean default false), `notes` (text), `created_at`.
5. **`campaigns`**:
   - `id` (PK), `session_id` (FK -> `sessions.id` onDelete cascade), `external_uid` (unique text), `setup_name` (text), `direction` (`LONG` | `SHORT`), `entry_time` (ISO text), `exit_time` (ISO text), `total_qty` (integer), `gross_pnl` (real), `commission` (real), `net_pnl` (real), `mae_max` (real), `mfe_max` (real), `telemetry_json` (text/JSON, radiografía estructurada), `raw_log` (text, log pegado o capturado), `tags_json` (text/JSON), `trader_notes` (text), `created_at`.
6. **`trade_legs`**:
   - `id` (PK), `campaign_id` (FK -> `campaigns.id` onDelete cascade), `entry_name`, `exit_name`, `qty`, `entry_price`, `exit_price`, `entry_time`, `exit_time`, `net_pnl`, `commission`, `bars`, `mae`, `mfe`.
7. **`attachments`**:
   - `id` (PK), `campaign_id` (nullable FK -> `campaigns.id` onDelete cascade), `session_id` (nullable FK -> `sessions.id` onDelete cascade), `file_path` (ruta relativa dentro de `media/`), `original_name`, `mime_type`, `caption`, `created_at`.

## 3. Reglas de Seguridad e Integridad
- Todas las importaciones de sesión + campañas + patas se ejecutan dentro de una **transacción SQLite** (`db.transaction(...)`).
- Al servir imágenes desde un endpoint (`/api/media/[...path]`), sanitizar estrictamente el path (`path.basename` / comprobar que el path resuelto quede dentro de `MEDIA_DIR`) para prevenir *path traversal*.
- Validar los cambios de esquema ejecutando migraciones/push de Drizzle y una prueba rápida de lectura/escritura.
