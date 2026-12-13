'use client';

import type { TradeDirection, TradingEnvironment } from '@/db/schema';
import type { AttachmentItem } from '@/components/dashboard/MediaGallery';

export interface FichaLegInput {
  id: number;
  entryName: string;
  exitName: string;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  netPnl: number;
  commission: number;
  bars: number;
  mae: number;
  mfe: number;
}

export interface FichaHdInput {
  campaignId: number;
  externalUid: string;
  setupName: string;
  direction: TradeDirection;
  entryTime: string;
  exitTime: string;
  totalQty: number;
  commission: number;
  netPnl: number;
  maeMax: number;
  mfeMax: number;
  accountName: string;
  environment: TradingEnvironment;
  strategyCode: string;
  versionTag: string;
  instrument: string;
  tags: string[];
  telemetry: Record<string, unknown> | null;
  legs: FichaLegInput[];
  attachments: AttachmentItem[];
  rawLog: string;
  traderNotes: string;
}

const CANVAS_W = 1600;
const PADDING = 40;
const CONTENT_W = CANVAS_W - PADDING * 2; // 1520px

const FONT_SANS =
  'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const FONT_MONO =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function formatMoney(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

/**
 * Envuelve texto en múltiples líneas preservando saltos explícitos y rompiendo
 * palabras muy largas por carácter si superan maxWidth.
 */
function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const rawLines = text.split(/\r?\n/);
  const result: string[] = [];

  for (const rawLine of rawLines) {
    if (rawLine === '') {
      result.push('');
      continue;
    }

    const words = rawLine.split(' ');
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          result.push(current);
          current = '';
        }
        // Si la palabra individual es más ancha que maxWidth, partir por carácter
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) result.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }

    result.push(current);
  }

  return result;
}

interface LoadedAttachmentImage {
  originalName: string;
  img: HTMLImageElement;
  drawW: number;
  drawH: number;
}

async function loadImageElement(
  att: AttachmentItem
): Promise<LoadedAttachmentImage | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Algunos navegadores lanzan decode() tras cargar SVG/webp; continuar si naturalWidth > 0
      }
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        resolve(null);
        return;
      }
      const drawW = CONTENT_W;
      const drawH = Math.round((img.naturalHeight / img.naturalWidth) * drawW);
      resolve({
        originalName: att.originalName,
        img,
        drawW,
        drawH,
      });
    };
    img.onerror = () => resolve(null);
    img.src = att.url;
  });
}

function drawSectionHeading(
  ctx: CanvasRenderingContext2D,
  y: number,
  title: string,
  accentColor: string
): number {
  ctx.fillStyle = accentColor;
  ctx.fillRect(PADDING, y + 4, 5, 18);
  ctx.font = `700 15px ${FONT_SANS}`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(title.toUpperCase(), PADDING + 16, y + 19);
  return y + 34;
}

export async function generateTradeFichaPngBlob(
  data: FichaHdInput
): Promise<Blob> {
  const loadedImages = (
    await Promise.all(data.attachments.map((att) => loadImageElement(att)))
  ).filter((item): item is LoadedAttachmentImage => item !== null);

  // Canvas temporal inicial solo para medir dimensiones reales antes de dimensionar
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = 100;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo HTML5 2D.');
  }

  const innerBoxPad = 24;
  const textMaxW = CONTENT_W - innerBoxPad * 2;

  // --- FASE 1: MEDIR ALTURA EXACTA DE TODOS LOS BLOQUES ---

  // Tags layout
  const tagLines: Array<Array<{ text: string; w: number }>> = [];
  if (data.tags.length > 0) {
    ctx.font = `600 15px ${FONT_SANS}`;
    let row: Array<{ text: string; w: number }> = [];
    let rowW = 0;
    for (const rawTag of data.tags) {
      const label = `#${rawTag}`;
      const pillW = Math.ceil(ctx.measureText(label).width) + 28;
      if (row.length > 0 && rowW + 10 + pillW > CONTENT_W - 48) {
        tagLines.push(row);
        row = [{ text: label, w: pillW }];
        rowW = pillW;
      } else {
        row.push({ text: label, w: pillW });
        rowW += (row.length > 1 ? 10 : 0) + pillW;
      }
    }
    if (row.length > 0) tagLines.push(row);
  }

  const headerTagsH = tagLines.length > 0 ? tagLines.length * 42 + 12 : 0;
  const headerBlockH = 152 + headerTagsH;

  // Patas table height
  const legsHeaderH = 44;
  const legRowH = 44;
  const legsTableH =
    data.legs.length > 0 ? legsHeaderH + data.legs.length * legRowH : 52;

  // Telemetría chips layout
  const telemetryEntries = data.telemetry
    ? Object.entries(data.telemetry)
    : [];
  const telemetryRows: Array<
    Array<{ keyText: string; valText: string; w: number }>
  > = [];
  if (telemetryEntries.length > 0) {
    let row: Array<{ keyText: string; valText: string; w: number }> = [];
    let rowW = 0;
    for (const [k, v] of telemetryEntries) {
      const keyText = `${k}: `;
      const valText = String(v);
      ctx.font = `500 14px ${FONT_SANS}`;
      const kW = ctx.measureText(keyText).width;
      ctx.font = `700 14px ${FONT_MONO}`;
      const vW = ctx.measureText(valText).width;
      const chipW = Math.ceil(kW + vW) + 28;
      if (row.length > 0 && rowW + 12 + chipW > textMaxW) {
        telemetryRows.push(row);
        row = [{ keyText, valText, w: chipW }];
        rowW = chipW;
      } else {
        row.push({ keyText, valText, w: chipW });
        rowW += (row.length > 1 ? 12 : 0) + chipW;
      }
    }
    if (row.length > 0) telemetryRows.push(row);
  }
  const telemetryBoxH =
    telemetryRows.length > 0 ? telemetryRows.length * 42 + 28 : 0;

  // Log NT8 completo
  ctx.font = `400 15px ${FONT_MONO}`;
  const cleanLog = data.rawLog.trim();
  const logLines = cleanLog
    ? wrapTextLines(ctx, cleanLog, textMaxW)
    : ['Sin log NT8 registrado para esta operación.'];
  const logLineH = 24;
  const logBoxH = logLines.length * logLineH + innerBoxPad * 2;

  // Notas del Trader completas
  ctx.font = `400 15px ${FONT_SANS}`;
  const cleanNotes = data.traderNotes.trim();
  const noteLines = cleanNotes
    ? wrapTextLines(ctx, cleanNotes, textMaxW)
    : ['Sin notas registradas del trader.'];
  const noteLineH = 24;
  const noteBoxH = noteLines.length * noteLineH + innerBoxPad * 2;

  // Suma total vertical
  let totalH = PADDING;
  totalH += headerBlockH + 28; // Cabecera
  totalH += 34 + legsTableH + 28; // Patas

  if (loadedImages.length > 0) {
    totalH += 34; // Título capturas
    for (const item of loadedImages) {
      totalH += item.drawH + 34 + 18; // Imagen + pie + espacio
    }
    totalH += 12;
  }

  if (telemetryRows.length > 0) {
    totalH += 34 + telemetryBoxH + 28;
  }

  totalH += 34 + logBoxH + 28; // Log completo
  totalH += 34 + noteBoxH + 28; // Notas completas
  totalH += 32 + PADDING; // Footer ficha

  // --- FASE 2: DIMENSIONAR Y DIBUJAR ---
  canvas.width = CANVAS_W;
  canvas.height = totalH;

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, CANVAS_W, totalH);

  let y = PADDING;

  // 1. BLOQUE CABECERA GRANDE
  drawRoundedRect(
    ctx,
    PADDING,
    y,
    CONTENT_W,
    headerBlockH,
    16,
    '#0f172a',
    '#1e293b'
  );

  // Línea superior de título y badges
  let cursorX = PADDING + 26;
  const titleY = y + 48;

  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillStyle = '#f8fafc';
  const mainTitle = `Expediente · ${data.setupName}`;
  ctx.fillText(mainTitle, cursorX, titleY);
  cursorX += ctx.measureText(mainTitle).width + 18;

  // Pill Dirección
  const isLong = data.direction === 'LONG';
  ctx.font = `700 15px ${FONT_SANS}`;
  const dirW = ctx.measureText(data.direction).width + 26;
  drawRoundedRect(
    ctx,
    cursorX,
    titleY - 22,
    dirW,
    30,
    8,
    isLong ? 'rgba(16,185,129,0.18)' : 'rgba(244,63,94,0.18)',
    isLong ? 'rgba(16,185,129,0.45)' : 'rgba(244,63,94,0.45)'
  );
  ctx.fillStyle = isLong ? '#6ee7b7' : '#fda4af';
  ctx.fillText(data.direction, cursorX + 13, titleY - 1);
  cursorX += dirW + 14;

  // Pills Contexto (Cuenta, Estrategia+Ver, Instrumento)
  const metaPills = [
    {
      label: `${data.accountName} · ${data.environment}`,
      fg: '#7dd3fc',
      bg: '#1e293b',
    },
    {
      label: `${data.strategyCode} (${data.versionTag})`,
      fg: '#e2e8f0',
      bg: '#1e293b',
    },
    {
      label: data.instrument,
      fg: '#cbd5e1',
      bg: '#1e293b',
    },
  ];
  ctx.font = `600 15px ${FONT_SANS}`;
  for (const pill of metaPills) {
    const pw = ctx.measureText(pill.label).width + 24;
    if (cursorX + pw < CANVAS_W - PADDING - 20) {
      drawRoundedRect(ctx, cursorX, titleY - 22, pw, 30, 8, pill.bg, '#334155');
      ctx.fillStyle = pill.fg;
      ctx.fillText(pill.label, cursorX + 12, titleY - 1);
      cursorX += pw + 10;
    }
  }

  // Línea de métricas grandes (17px / 22px PnL)
  const metricsY = y + 96;
  ctx.font = `500 17px ${FONT_MONO}`;
  ctx.fillStyle = '#94a3b8';
  const timeRange = `${data.entryTime.replace('T', ' ')} → ${data.exitTime.replace('T', ' ')}`;
  ctx.fillText(timeRange, PADDING + 26, metricsY);

  let mx = PADDING + 26 + ctx.measureText(timeRange).width + 28;
  ctx.font = `500 17px ${FONT_SANS}`;
  const metricsText = `Qty: ${data.totalQty}   ·   Comisión: $${data.commission.toFixed(
    2
  )}   ·   MAE Máx: $${data.maeMax.toFixed(2)}   ·   MFE Máx: $${data.mfeMax.toFixed(2)}`;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(metricsText, mx, metricsY);
  mx += ctx.measureText(metricsText).width + 24;

  // PnL Neto destacado a la derecha
  const pnlLabel = `PnL Neto: ${formatMoney(data.netPnl, true)}`;
  ctx.font = `700 22px ${FONT_SANS}`;
  const pnlW = ctx.measureText(pnlLabel).width;
  const pnlX = Math.max(mx, CANVAS_W - PADDING - 26 - pnlW);
  ctx.fillStyle = data.netPnl >= 0 ? '#34d399' : '#fb7185';
  ctx.fillText(pnlLabel, pnlX, metricsY + 1);

  // Línea de etiquetas (#tags)
  if (tagLines.length > 0) {
    let ty = y + 124;
    ctx.font = `600 15px ${FONT_SANS}`;
    for (const row of tagLines) {
      let tx = PADDING + 26;
      for (const pill of row) {
        drawRoundedRect(
          ctx,
          tx,
          ty,
          pill.w,
          32,
          16,
          'rgba(14,165,233,0.16)',
          'rgba(56,189,248,0.45)'
        );
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(pill.text, tx + 14, ty + 21);
        tx += pill.w + 10;
      }
      ty += 42;
    }
  } else {
    ctx.font = `400 14px ${FONT_SANS}`;
    ctx.fillStyle = '#64748b';
    ctx.fillText('Etiquetas: ninguna asignada', PADDING + 26, y + 132);
  }

  y += headerBlockH + 28;

  // 2. BLOQUE TABLA DE PATAS EJECUTADAS (15-16px)
  y = drawSectionHeading(
    ctx,
    y,
    `Patas Ejecutadas (${data.legs.length})`,
    '#38bdf8'
  );

  drawRoundedRect(
    ctx,
    PADDING,
    y,
    CONTENT_W,
    legsTableH,
    12,
    '#0f172a',
    '#1e293b'
  );

  if (data.legs.length > 0) {
    drawRoundedRect(ctx, PADDING + 1, y + 1, CONTENT_W - 2, legsHeaderH, 10, '#131f33');
    const colX = [
      PADDING + 20, // Entrada
      PADDING + 290, // Salida
      PADDING + 580, // Qty
      PADDING + 660, // Precios
      PADDING + 920, // Barras
      PADDING + 1030, // MAE / MFE
      PADDING + 1270, // Com.
      PADDING + 1495, // PnL (right aligned)
    ];

    ctx.font = `600 14px ${FONT_SANS}`;
    ctx.fillStyle = '#94a3b8';
    const thY = y + 28;
    ctx.fillText('ENTRADA', colX[0], thY);
    ctx.fillText('SALIDA', colX[1], thY);
    ctx.fillText('QTY', colX[2], thY);
    ctx.fillText('PRECIOS', colX[3], thY);
    ctx.fillText('BARRAS', colX[4], thY);
    ctx.fillText('MAE / MFE', colX[5], thY);
    ctx.fillText('COM.', colX[6], thY);
    ctx.textAlign = 'right';
    ctx.fillText('PNL NETO', colX[7], thY);
    ctx.textAlign = 'left';

    data.legs.forEach((leg, idx) => {
      const rowTop = y + legsHeaderH + idx * legRowH;
      if (idx % 2 === 1) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.fillRect(PADDING + 2, rowTop, CONTENT_W - 4, legRowH);
      }
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(PADDING + 2, rowTop, CONTENT_W - 4, 1);

      const textY = rowTop + 28;
      ctx.font = `500 15px ${FONT_MONO}`;
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(leg.entryName, colX[0], textY);

      ctx.font = `500 15px ${FONT_SANS}`;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(leg.exitName, colX[1], textY);
      ctx.fillText(String(leg.qty), colX[2], textY);
      ctx.fillText(`${leg.entryPrice} → ${leg.exitPrice}`, colX[3], textY);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(String(leg.bars), colX[4], textY);
      ctx.fillText(
        `$${leg.mae.toFixed(2)} / $${leg.mfe.toFixed(2)}`,
        colX[5],
        textY
      );
      ctx.fillText(`$${leg.commission.toFixed(2)}`, colX[6], textY);

      ctx.font = `700 16px ${FONT_SANS}`;
      ctx.fillStyle = leg.netPnl >= 0 ? '#34d399' : '#fb7185';
      ctx.textAlign = 'right';
      ctx.fillText(formatMoney(leg.netPnl, true), colX[7], textY);
      ctx.textAlign = 'left';
    });
  }

  y += legsTableH + 28;

  // 3. BLOQUE CAPTURA(S) DE GRÁFICA NT8 A TODO ANCHO ÚTIL (1520px)
  if (loadedImages.length > 0) {
    y = drawSectionHeading(
      ctx,
      y,
      `Capturas de Gráfica NT8 (${loadedImages.length})`,
      '#10b981'
    );

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (const item of loadedImages) {
      drawRoundedRect(
        ctx,
        PADDING,
        y,
        CONTENT_W,
        item.drawH + 34,
        12,
        '#090d16',
        '#1e293b'
      );
      ctx.drawImage(item.img, PADDING, y, item.drawW, item.drawH);
      ctx.font = `500 13px ${FONT_MONO}`;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(item.originalName, PADDING + 14, y + item.drawH + 22);
      y += item.drawH + 34 + 18;
    }

    y += 12;
  }

  // 4. BLOQUE TELEMETRÍA ESTRUCTURADA
  if (telemetryRows.length > 0) {
    y = drawSectionHeading(ctx, y, 'Telemetría Estructurada', '#a78bfa');
    drawRoundedRect(
      ctx,
      PADDING,
      y,
      CONTENT_W,
      telemetryBoxH,
      12,
      '#0f172a',
      '#1e293b'
    );

    let cy = y + 16;
    for (const row of telemetryRows) {
      let cx = PADDING + innerBoxPad;
      for (const chip of row) {
        drawRoundedRect(ctx, cx, cy, chip.w, 32, 8, '#090d16', '#334155');
        ctx.font = `500 14px ${FONT_SANS}`;
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(chip.keyText, cx + 14, cy + 21);
        const kW = ctx.measureText(chip.keyText).width;

        ctx.font = `700 14px ${FONT_MONO}`;
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(chip.valText, cx + 14 + kW, cy + 21);
        cx += chip.w + 12;
      }
      cy += 42;
    }

    y += telemetryBoxH + 28;
  }

  // 5A. LOG / RADIOGRAFÍA NINJATRADER 8 COMPLETO
  y = drawSectionHeading(
    ctx,
    y,
    'Log / Radiografía NinjaTrader 8',
    '#f59e0b'
  );
  drawRoundedRect(ctx, PADDING, y, CONTENT_W, logBoxH, 12, '#090d16', '#1e293b');
  ctx.font = `400 15px ${FONT_MONO}`;
  logLines.forEach((line, idx) => {
    const lineY = y + innerBoxPad + 16 + idx * logLineH;
    const isErrOrAbort =
      line.includes('Aborto') ||
      line.includes('Stop loss') ||
      line.includes('PERDIDA') ||
      line.includes('STRIKE');
    const isWinOrTarget =
      line.includes('BE GLOBAL') ||
      line.includes('Profit target') ||
      line.includes('GANANCIA');
    ctx.fillStyle = !cleanLog
      ? '#64748b'
      : isErrOrAbort
        ? '#fda4af'
        : isWinOrTarget
          ? '#6ee7b7'
          : '#e2e8f0';
    ctx.fillText(line, PADDING + innerBoxPad, lineY);
  });
  y += logBoxH + 28;

  // 5B. NOTAS DEL TRADER COMPLETAS
  y = drawSectionHeading(ctx, y, 'Notas del Trader', '#34d399');
  drawRoundedRect(
    ctx,
    PADDING,
    y,
    CONTENT_W,
    noteBoxH,
    12,
    '#0f172a',
    '#1e293b'
  );
  ctx.font = `400 15px ${FONT_SANS}`;
  ctx.fillStyle = cleanNotes ? '#f1f5f9' : '#64748b';
  noteLines.forEach((line, idx) => {
    const lineY = y + innerBoxPad + 16 + idx * noteLineH;
    ctx.fillText(line, PADDING + innerBoxPad, lineY);
  });
  y += noteBoxH + 28;

  // Footer de referencia
  ctx.font = `500 13px ${FONT_MONO}`;
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    `Trading Journal Web · Campaña #${data.campaignId} · UID: ${data.externalUid}`,
    PADDING,
    y + 16
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo codificar la Ficha HD a PNG.'));
          return;
        }
        resolve(blob);
      },
      'image/png',
      1
    );
  });
}

export async function copyOrDownloadFichaHd(
  data: FichaHdInput
): Promise<'copied' | 'downloaded'> {
  const blob = await generateTradeFichaPngBlob(data);

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
      return 'copied';
    } catch {
      // Fallback a descarga si el navegador bloquea el portapapeles
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSetup = data.setupName.replace(/[^a-zA-Z0-9_-]/g, '_');
  a.href = url;
  a.download = `ficha-hd-${safeSetup}-${data.campaignId}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
