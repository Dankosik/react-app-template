import type { Integrations } from './router';
import { OrderStream } from './stream';

export const integrations: Integrations = { Stream: OrderStream };
