import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

/**
 * Error de conflicto cuando una sesión está sellada o bloqueada por otro RunId.
 */
export class SessionLockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionLockError';
  }
}

/**
 * Parsea un parámetro de ruta numérico positivo.
 */
export function parseNumericId(rawId: string): number | null {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

/**
 * Normaliza respuestas de error en español para las rutas API.
 */
export function apiErrorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof ZodError) {
    const details = error.errors
      .map((issue) => `${issue.path.join('.') || 'campo'}: ${issue.message}`)
      .join('; ');
    return NextResponse.json(
      { error: `Datos inválidos (${details})` },
      { status: 400 }
    );
  }

  if (error instanceof SessionLockError) {
    return NextResponse.json(
      { error: error.message, code: 'SESSION_LOCKED' },
      { status: 409 }
    );
  }

  if (error instanceof Error) {
    const msg = error.message;
    if (msg.includes('UNIQUE constraint failed')) {
      return NextResponse.json(
        { error: 'Ya existe un registro con ese identificador o nombre.' },
        { status: 409 }
      );
    }
    if (msg.includes('FOREIGN KEY constraint failed')) {
      return NextResponse.json(
        {
          error:
            'No se puede eliminar este registro porque ya está asociado a sesiones operadas.',
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}

/**
 * Valida y formatea opcionalmente un string JSON de parámetros base.
 * Devuelve null si viene vacío, o el string JSON normalizado si es válido.
 */
export function normalizeOptionalJsonText(raw?: string | null): string | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  const parsed = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Los parámetros base deben ser un objeto JSON (ej. {"Contracts": 2}).');
  }
  return JSON.stringify(parsed, null, 2);
}
