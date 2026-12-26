import { createDiagnostics } from './diagnostics';
import { ReportDownload } from './download';
import { Presence } from './presence';
import type { Integrations } from './router';
import { OrderStream } from './stream';
import { Upload } from './upload';

export const integrations: Integrations = {
  diagnostics: createDiagnostics,
  Stream: OrderStream,
  tools: props => (
    <>
      <Presence {...props} />
      <div className="actions">
        <Upload {...props} />
        {props.order.number === '42' && <ReportDownload {...props} />}
      </div>
    </>
  ),
};
