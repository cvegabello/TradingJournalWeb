import { DashboardClient } from '@/components/dashboard/DashboardClient';
import { queryAnalyticsDashboard } from '@/lib/analytics';

export const dynamic = 'force-dynamic';

export default function DashboardPage() {
  const initialData = queryAnalyticsDashboard();

  return <DashboardClient initialData={initialData} />;
}
