import { NextResponse } from 'next/server';
import { z } from 'zod';

import { db } from '@/db';
import { ACCOUNT_TYPES, accounts } from '@/db/schema';
import { apiErrorResponse } from '@/lib/api-utils';
import { listAccountsWithCounts } from '@/lib/catalogs';

const createAccountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre de la cuenta es obligatorio.')
    .max(80, 'Máximo 80 caracteres.'),
  accountType: z.enum(ACCOUNT_TYPES),
  initialBalance: z.coerce
    .number()
    .finite('El balance inicial debe ser un número válido.')
    .min(0, 'El balance inicial no puede ser negativo.')
    .default(0),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function GET() {
  try {
    return NextResponse.json({ accounts: listAccountsWithCounts() });
  } catch (error) {
    return apiErrorResponse(error, 'Error al consultar las cuentas.');
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createAccountSchema.parse(body);

    const created = db
      .insert(accounts)
      .values({
        traderId: 'default',
        name: parsed.name,
        accountType: parsed.accountType,
        initialBalance: parsed.initialBalance,
        notes: parsed.notes || null,
      })
      .returning()
      .get();

    return NextResponse.json(
      { account: { ...created, sessionCount: 0 } },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error, 'Error al crear la cuenta.');
  }
}
