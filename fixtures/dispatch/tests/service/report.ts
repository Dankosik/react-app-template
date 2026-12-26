import type { ServerResponse } from 'node:http';

export type ReportFault = 'login' | 'truncated' | 'missingName' | 'unsafeName' | 'wrongOrder' | 'oversize';

const reports = {
  north: 'Dispatch north/42\nCheck dock lights · Pier 6\n',
  south: 'Dispatch south/42\nReplace pump seal · Station 12\n',
};

export async function sendReport(
  response: ServerResponse,
  workspace: keyof typeof reports,
  fault: ReportFault | undefined,
  waitFor: Promise<void> | undefined,
  authorized: () => boolean,
) {
  response.setHeader('Cache-Control', 'no-store');
  if (fault === 'login') {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Sign in</h1>');
    return;
  }
  const report = fault === 'wrongOrder' ? reports.south : reports[workspace];
  const body = Buffer.from(fault === 'oversize' ? `${report}${'x'.repeat(65536)}\n` : report);
  if (fault !== 'missingName') {
    const name = fault === 'unsafeName' ? '../run.exe' : 'Bericht-Küste-42.txt';
    response.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  }
  response.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': fault === 'truncated' ? body.length + 10 : body.length,
  });
  if (fault === 'truncated') {
    // The received prefix alone would pass the format check.
    response.write(body, () => response.destroy());
    return;
  }
  if (waitFor) {
    response.flushHeaders();
    await waitFor;
    if (!authorized()) {
      response.destroy();
      return;
    }
  }
  response.end(body);
}
