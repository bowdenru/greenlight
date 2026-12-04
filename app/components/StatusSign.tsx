import { STATUS_LABEL } from '../lib/supabase';

export function StatusSign({ status }: { status: string }) {
  return <span className={`sign s-${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}
