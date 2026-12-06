import { NextResponse } from 'next/server';
import { z } from 'zod';

import { apiErrorResponse } from '@/lib/api-utils';
import {
  deleteSessionsByIds,
  listLoadedSessions,
} from '@/lib/sessions-service';

const bulkDeleteSchema = z.object({
  ids: z
    .array(z.coerce.number().int().positive())
    .min(1, 'Selecciona al menos una sesión para eliminar.')
    .max(500),
});

export async function GET() {
  try {
    const sessions = listLoadedSessions();
    return NextResponse.json({ sessions });
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al consultar el historial de sesiones cargadas.'
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const parsed = bulkDeleteSchema.parse(body);
    const result = deleteSessionsByIds(parsed.ids);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return apiErrorResponse(error, 'Error al eliminar las sesiones.');
  }
}
