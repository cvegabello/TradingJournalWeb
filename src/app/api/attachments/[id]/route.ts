import fs from 'node:fs';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import { attachments } from '@/db/schema';
import { apiErrorResponse, parseNumericId } from '@/lib/api-utils';
import { resolveSafeMediaPath } from '@/lib/storage';

const patchAttachmentSchema = z.object({
  caption: z.string().trim().max(300).optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
    }

    const body = await request.json();
    const parsed = patchAttachmentSchema.parse(body);

    const updated = db
      .update(attachments)
      .set({ caption: parsed.caption || null })
      .where(eq(attachments.id, id))
      .returning()
      .get();

    if (!updated) {
      return NextResponse.json(
        { error: 'Adjunto no encontrado.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      attachment: { ...updated, url: `/api/media/${updated.filePath}` },
    });
  } catch (error) {
    return apiErrorResponse(error, 'Error al actualizar la descripción.');
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
    }

    const deleted = db
      .delete(attachments)
      .where(eq(attachments.id, id))
      .returning()
      .get();

    if (!deleted) {
      return NextResponse.json(
        { error: 'Adjunto no encontrado.' },
        { status: 404 }
      );
    }

    try {
      const target = resolveSafeMediaPath(deleted.filePath);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch {
      // Si el archivo ya no existía en disco, el registro en BD igualmente quedó limpio
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, 'Error al eliminar la captura.');
  }
}
