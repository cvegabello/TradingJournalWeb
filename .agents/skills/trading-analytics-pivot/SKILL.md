---
name: trading-analytics-pivot
description: >-
  Use this skill when implementing KPI calculations, dashboard charts, the dynamic
  pivot/grouping grid with TanStack Table, or the trade detail modal with Ctrl+V
  image paste and NinjaTrader log formatting.
---

# Analítica, Cubo Dinámico y Expediente del Trade

Este skill define las métricas financieras exactas, el funcionamiento de la Grilla/Cubo agrupable y la vista de detalle al hacer doble clic.

## 1. KPIs y Fórmulas Exactas (Nivel Campaña + Días `$0.00`)
Calcular las métricas principales sobre **Campañas** (y mostrar como dato secundario el desglose por patas si aplica):
- **PnL Neto Acumulado:** Suma de `net_pnl` de las campañas filtradas.
- **Win Rate %:** `(Campañas con net_pnl > 0 / Total Campañas) * 100`.
- **Profit Factor:** `Suma(ganancias brutas netas > 0) / Abs(Suma(pérdidas netas < 0))` (si no hay pérdidas, mostrar `∞` o `N/A`).
- **Expectancy (Esperanza Matemática por Campaña):** `(WinRate * AvgWin) - (LossRate * AvgLoss)`.
- **Max Drawdown ($):** Caída máxima desde el pico acumulado histórico de la curva de equidad filtrada.
- **Días Operados vs Días `$0.00`:** Contar `sessions` con `is_zero_trade_day = true` por separado para mostrar tanto rendimiento por día activo como por sesión corrida.

## 2. Grilla Dinámica / Cubo con `@tanstack/react-table`
- **Filtros combinables globales:** Rango de fechas, Cuenta (`Playback`, `Sim`, `Live`), Estrategia, Versión, Instrumento (`MES`/`ES`), Dirección (`LONG`/`SHORT`), Setup (`Ratchet`, `Cascada50`, `T1`, etc.), Motivo de salida (`Exit name`) y Franja horaria.
- **Selector de Dimensión / Agrupación (Vista Cubo):** Permitir alternar o agrupar filas dinámicamente por:
  1. Sin agrupar (Lista cronológica de Campañas — expandible para ver `_C1`, `_C2`).
  2. Por **Fecha** (`session_date`).
  3. Por **Estrategia + Versión**.
  4. Por **Motivo de Salida** (a nivel de patas, mostrando cuánto suma/resta `AbortoCuna`, `Profit target`, `Upper35`, `Stop loss`).
  5. Por **Hora del día** (ej. bloques `09:30–10:00`, `10:00–11:00`, etc.).
- Cada grupo muestra totales agregados (`Trades`, `Win %`, `Profit Factor`, `PnL Neto`, `Comisión`, `MAE Máx`, `MFE Máx`).

## 3. Expediente del Trade (Modal o Drawer por Doble Clic)
Al hacer **doble clic** en cualquier fila de campaña:
- **Resumen y Patas:** Tabla limpia con cada pata (`_C1`, `_C2`, `_C3`), precio entrada/salida, barras, MAE/MFE y PnL.
- **Galería de Gráficas con `Ctrl+V`:** Listener `onPaste` activo dentro del modal para pegar capturas directo desde el portapapeles de Windows (además de Drag & Drop / selector de archivo), con vista ampliada (lightbox) al hacer clic en cualquier imagen.
- **Visor de Log / Radiografía NT8:** Caja editable para pegar fragmentos del *Output* de NinjaTrader 8, acompañada de una vista formateada que resalte visualmente etiquetas clave (`Profundidad`, `Sep EMA200`, `Pend EMA200`, `TEMA9 Slope`, `AbortoCuna`, `BE GLOBAL`, `Stop loss`).
- **Notas y Tags:** Campo de notas del trader y etiquetas rápidas (`tendencia`, `choppy`, `regla-ok`, `revisar`).
