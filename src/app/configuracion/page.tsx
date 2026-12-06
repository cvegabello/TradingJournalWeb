import { CatalogManager } from '@/components/configuracion/CatalogManager';
import {
  listAccountsWithCounts,
  listStrategiesWithVersions,
} from '@/lib/catalogs';

export const dynamic = 'force-dynamic';

export default function ConfiguracionPage() {
  const initialAccounts = listAccountsWithCounts();
  const initialStrategies = listStrategiesWithVersions();

  return (
    <CatalogManager
      initialAccounts={initialAccounts}
      initialStrategies={initialStrategies}
    />
  );
}
