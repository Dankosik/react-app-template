import type { QueueView } from './queue-rows';
import { QueueTable } from './queue-table';
import { QueueVirtual } from './queue-virtual';

export const queueViews: QueueView[] = [
  { id: 'table', label: 'Table', size: 25, Rows: QueueTable },
  { id: 'virtual', label: 'Long list', size: 500, Rows: QueueVirtual },
];
