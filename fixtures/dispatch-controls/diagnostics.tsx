import { createDiagnostics } from './diagnostics';
import type { Integrations } from './router';

export const integrations: Integrations = { diagnostics: createDiagnostics };
