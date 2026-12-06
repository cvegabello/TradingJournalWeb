---
name: nt8-telemetry-contract
description: >-
  Use this skill when designing or implementing the future JSON ingestion API
  (/api/ingest) or standard telemetry payload contract for automated exports
  from NinjaTrader 8 C# strategies (Option C).
---

# Contrato Estándar de Telemetría NT8 (Futura Opción C)

Este skill define el formato JSON unificado que cualquier estrategia C# de NinjaTrader 8 (`Tick610_CascadaVegaES`, `Tick610_DumboES`, o futuras estrategias) enviará o escribirá para sincronizarse automáticamente con el Journal Web sin exportaciones manuales de Excel.

> **Nota de alcance V1:** No modificar archivos de estrategias de NinjaTrader desde este repositorio web; aquí solo se define y prepara el receptor (`POST /api/ingest` + importador de carpeta opcional) listo para conectarse cuando el usuario active el módulo en NT8.

## 1. Payload Estándar de Sesión + Campaña (`v1`)
```json
{
  "schemaVersion": "1.0",
  "account": {
    "name": "Playback101",
    "type": "PLAYBACK"
  },
  "strategy": {
    "codeName": "Tick610_CascadaVegaES",
    "version": "9.0"
  },
  "session": {
    "date": "2026-12-04",
    "instrument": "MES 12-26",
    "environment": "PLAYBACK",
    "parameters": {
      "Contracts": 2,
      "RatchetEmaMinSlopeThreshold": 0.01,
      "RatchetMinSwingDepthPercent": 15.0
    }
  },
  "campaign": {
    "externalUid": "20261204_093523_Tick610_CascadaVegaES_Short",
    "setupName": "Ratchet",
    "direction": "SHORT",
    "entryTime": "2026-12-04T09:35:23-05:00",
    "exitTime": "2026-12-04T09:42:10-05:00",
    "telemetry": {
      "swingDepthPercent": 42.1,
      "emaSeparationPercent": 18.4,
      "emaSlope": -0.031,
      "tema9Slope": -0.95
    },
    "rawLog": "12/4/2026 9:35:23 AM - [CASCADA_VEGA v9.0] ...",
    "legs": [
      {
        "entryName": "Ratchet_Short_C1",
        "exitName": "Profit target",
        "qty": 1,
        "entryPrice": 7375.75,
        "exitPrice": 7371.25,
        "entryTime": "2026-12-04T09:35:23-05:00",
        "exitTime": "2026-12-04T09:35:32-05:00",
        "netPnl": 21.20,
        "commission": 1.30,
        "bars": 2,
        "mae": 0.0,
        "mfe": 26.25
      }
    ]
  }
}
```

## 2. Reglas del Endpoint `POST /api/ingest`
- **Validación estricta:** Validar el JSON con `zod` antes de tocar la base de datos.
- **Auto-registro seguro:** Si `account` o `strategy_version` aún no existen, crearlos automáticamente o asociarlos por clave única dentro de la transacción.
- **Idempotencia:** Si `externalUid` ya existe en `campaigns`, actualizar solo si falta `telemetry_json`/`raw_log` sin duplicar registros ni patas.
- **Compatibilidad de carpeta Inbox:** Soportar también lectura de archivos `.json` colocados en `<DATA_DIR>/inbox/` (moviéndolos a `processed/` o `failed/` tras procesarlos) pensando en el flujo con el servidor Linux Samba.
