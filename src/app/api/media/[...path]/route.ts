import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

import { resolveSafeMediaPath } from '@/lib/storage';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: pathSegments } = await context.params;
    const resolved = resolveSafeMediaPath(pathSegments);

    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      return NextResponse.json(
        { error: 'Archivo multimedia no encontrado.' },
        { status: 404 }
      );
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
    const fileBuffer = fs.readFileSync(resolved);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Ruta multimedia inválida.' },
      { status: 403 }
    );
  }
}
