import fs from 'node:fs';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';

import { db } from '@/db';
import { attachments, campaigns, sessions } from '@/db/schema';
import { apiErrorResponse } from '@/lib/api-utils';
import {
  buildMediaRelativePath,
  ensureDataDirectories,
  resolveSafeMediaPath,
} from '@/lib/storage';

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_BYTES = 15 * 1024 * 1024; // 15 MB

export async function POST(request: Request) {
  try {
    ensureDataDirectories();
    const formData = await request.formData();
    const file = formData.get('file');
    const campaignIdRaw = formData.get('campaignId');
    const sessionIdRaw = formData.get('sessionId');
    const captionRaw = formData.get('caption');

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'No se recibió ningún archivo de imagen.' },
        { status: 400 }
      );
    }

    const hasCampaignId =
      campaignIdRaw !== null && String(campaignIdRaw).trim() !== '';
    const hasSessionId =
      sessionIdRaw !== null && String(sessionIdRaw).trim() !== '';

    if (!hasCampaignId && !hasSessionId) {
      return NextResponse.json(
        { error: 'Debes indicar campaignId o sessionId.' },
        { status: 400 }
      );
    }

    let campaignId: number | null = null;
    let sessionId: number | null = null;

    if (hasCampaignId) {
      const parsedId = Number(campaignIdRaw);
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        return NextResponse.json(
          { error: 'campaignId inválido.' },
          { status: 400 }
        );
      }
      const campaign = db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, parsedId))
        .get();
      if (!campaign) {
        return NextResponse.json(
          { error: 'La campaña asociada no existe.' },
          { status: 404 }
        );
      }
      campaignId = parsedId;
    } else if (hasSessionId) {
      const parsedId = Number(sessionIdRaw);
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        return NextResponse.json(
          { error: 'sessionId inválido.' },
          { status: 400 }
        );
      }
      const session = db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.id, parsedId))
        .get();
      if (!session) {
        return NextResponse.json(
          { error: 'La sesión asociada no existe.' },
          { status: 404 }
        );
      }
      sessionId = parsedId;
    }

    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: 'La imagen debe pesar entre 1 byte y 15 MB.' },
        { status: 400 }
      );
    }

    const mimeType = file.type || 'image/png';
    const ext = ALLOWED_MIME_EXT[mimeType];
    if (!ext) {
      return NextResponse.json(
        {
          error:
            'Formato de imagen no soportado. Usa PNG, JPG, WEBP o GIF.',
        },
        { status: 400 }
      );
    }

    const relativePath = buildMediaRelativePath(ext);
    const absoluteTarget = resolveSafeMediaPath(relativePath);
    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(absoluteTarget, buffer);

    const created = db
      .insert(attachments)
      .values({
        campaignId,
        sessionId,
        filePath: relativePath,
        originalName: file.name || `captura.${ext}`,
        mimeType,
        caption:
          typeof captionRaw === 'string' && captionRaw.trim()
            ? captionRaw.trim()
            : null,
      })
      .returning()
      .get();

    return NextResponse.json(
      {
        attachment: {
          ...created,
          url: `/api/media/${created.filePath}`,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error, 'Error al guardar la captura adjunta.');
  }
}
