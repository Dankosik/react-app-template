import { ReportDownload } from './download';
import type { Integrations } from './router';

export const integrations: Integrations = {
  tools: props => props.order.number === '42' && <ReportDownload {...props} />,
};
