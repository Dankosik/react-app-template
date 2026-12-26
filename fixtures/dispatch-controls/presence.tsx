import { Presence } from './presence';
import type { Integrations } from './router';

export const integrations: Integrations = { tools: props => <Presence {...props} /> };
