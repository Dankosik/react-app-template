import type { Integrations } from './router';
import { Upload } from './upload';

export const integrations: Integrations = { tools: props => <Upload {...props} /> };
