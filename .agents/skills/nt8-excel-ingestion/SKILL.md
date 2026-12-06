---
name: nt8-excel-ingestion
description: >-
  Use this skill when building or modifying the NinjaTrader 8 Strategy Performance
  Excel/CSV importer, column parser, automatic account/strategy/date detection,
  campaign leg grouping, or deduplication logic.
---

# Ingesta de Reportes Strategy Performance (NinjaTrader 8)

Este skill define cómo leer, validar, agrupar y guardar archivos `.xlsx` y `.csv` exportados desde la ventana *Strategy Performance* de NinjaTrader 8.

## 1. Estructura Esperada del Archivo NT8 (23 Columnas)
Los reportes `.xlsx` de NinjaTrader 8 incluyen normalmente estas columnas en la primera fila:
`Trade number`, `Instrument`, `Account`, `Strategy`, `Market pos.`, `Qty`, `Entry price`, `Exit price`, `Entry time`, `Exit time`, `Entry name`, `Exit name`, `Profit`, `Cum. net profit`, `Commission`, `Clearing Fee`, `Exchange Fee`, `IP Fee`, `NFA Fee`, `MAE`, `MFE`, `ETD`, `Bars`.

### Reglas de Parseo
1. **Fechas Excel (`OADate`) y Strings:** SheetJS puede entregar `Entry time` / `Exit time` como número serial de Excel (ej. `46343.4708796296`) o texto (`11/17/2026 11:18:04 AM`). Convertir siempre de forma segura a timestamp ISO con precisión de segundos.
2. **Montos monetarios:** NT8 suele formatear negativos entre paréntesis, por ejemplo `($78.90)` o `-$78.90`. Limpiar símbolos `$`, comas y convertir `(...)` a número negativo antes de guardar (`-78.90`).
3. **Detección automática de contexto:** Leer las filas para extraer sin depender del nombre del archivo:
   - `Account` (ej. `Playback101`, `Sim101`, `Live`)
   - `Strategy` (ej. `Tick610_CascadaVegaES`, `Tick610_DumboES`)
   - `Instrument` (`MES ...` vs `ES ...`)
   - `session_date` (derivada de `Entry time` mínimo de la sesión)
4. **Versión de Estrategia:** El Excel de NT8 **no** contiene la versión (`v8.3`, `v9.0`, `v5.4`). En la vista previa de carga, pre-seleccionar la versión marcada como `is_active = true` para esa estrategia y permitir al usuario cambiarla antes de confirmar.

## 2. Agrupación de Patas (`trade_legs`) en Campañas (`campaigns`)
Cuando una estrategia opera múltiples contratos con salidas independientes (ej. `_C1`, `_C2`, `_C3`), NinjaTrader exporta una fila por cada salida:
- Agrupar filas que compartan exactamente: `Account` + `Strategy` + `Instrument` + `Market pos.` + `Entry time` (tolerancia 0–2 segundos si hubo fills parciales en la misma entrada).
- En la **Campaña padre (`campaigns`)**:
  - `total_qty`: suma de `Qty` de sus patas.
  - `net_pnl`: suma exacta de `Profit` de todas sus patas.
  - `commission`: suma de `Commission` (+ fees si existen).
  - `gross_pnl`: `net_pnl + commission`.
  - `entry_time`: el menor `Entry time` del grupo; `exit_time`: el mayor `Exit time` del grupo.
  - `mae_max` / `mfe_max`: máximo `MAE` y `MFE` observado entre sus patas (o suma si el usuario analiza exposición agregada; documentar claramente la regla aplicada en UI).
  - `setup_name`: derivar limpiamente del `Entry name` quitando sufijos `_C1`, `_C2`, `_C3` (ej. `Ratchet_Long_C1` → `Ratchet`).

## 3. Idempotencia (Anti-Duplicados)
- Calcular `external_uid` determinístico para cada campaña (por ejemplo SHA-256 de `account|strategy|instrument|direction|entry_time_iso|entry_price|total_qty`) y por pata (`trade_number|entry_time|exit_time|entry_name|exit_name|qty|net_pnl`).
- En la vista previa, marcar claramente cuántas campañas son **nuevas** y cuántas **ya existen** (omitidas sin error) para evitar duplicar dinero si el usuario vuelve a subir el mismo Excel.

## 4. Validación
Probar el parser creando tests unitarios o un script de verificación con casos reales: fila negativa `($78.90)`, fechas seriales `OADate`, campaña multi-pata `_C1`/`_C2`, y re-importación idempotente.
