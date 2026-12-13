import { IngestLogsClient } from '@/components/logs-ingesta/IngestLogsClient';
import { listIngestLogs } from '@/lib/ingest-logs';

export const dynamic = 'force-dynamic';

export default function LogsIngestaPage() {
  const initialData = listIngestLogs();
  return <IngestLogsClient initialData={initialData} />;
}
