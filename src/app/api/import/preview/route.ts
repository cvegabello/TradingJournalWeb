import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import { buildImportPreview } from '@/lib/import-service';
import { parseNt8WorkbookBuffer, type ParseNt8Result } from '@/lib/nt8-parser';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const entries = formData.getAll('files');
    const files = entries.filter((entry): entry is File => entry instanceof File);

    if (files.length === 0) {
      return NextResponse.json(
        { error: 'Debes adjuntar al menos un archivo .xlsx o .csv de NinjaTrader 8.' },
        { status: 400 }
      );
    }

    const parsedFiles: ParseNt8Result[] = [];
    for (const file of files) {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const parsed = parseNt8WorkbookBuffer(buffer, file.name);
      parsedFiles.push(parsed);
    }

    const preview = buildImportPreview(parsedFiles);
    return NextResponse.json(preview);
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al analizar el archivo de NinjaTrader 8.'
    );
  }
}
