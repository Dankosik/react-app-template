import type { QueueView } from './queue-rows';
import { QueueTable } from './queue-table';

export const queueViews: QueueView[] = [{ id: 'table', label: 'Table', size: 25, Rows: QueueTable }];
