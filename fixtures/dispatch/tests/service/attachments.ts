import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { components } from '../../src/product/dispatch';

type Scope = Pick<components['schemas']['Order'], 'workspace' | 'number'>;
type Attachment = Scope & { id: string; bytes: Buffer; principal: components['schemas']['Principal'] };

const signature = Buffer.from('89504e470d0a1a0a', 'hex');
const limit = 1024 * 1024;

export function attachmentRecords() {
  const attachments: Attachment[] = [];
  const receiving = new Set<Scope & { received: number }>();
  const matches = (scope: Scope) => (item: Scope) =>
    item.workspace === scope.workspace && item.number === scope.number;

  function list({ workspace, number }: Scope) {
    const here = matches({ workspace, number });
    return {
      workspace,
      number,
      pending: [...receiving].some(here),
      items: attachments.filter(here).map(({ id, bytes }) => ({ id, size: bytes.length })),
    };
  }

  async function accept(
    request: IncomingMessage,
    response: ServerResponse,
    owner: Omit<Attachment, 'bytes' | 'id'>,
    check: () => 401 | 403 | undefined,
    pause?: Promise<void>,
  ) {
    const id = z.uuid().safeParse(request.headers['x-upload-id']);
    if (!id.success) return 400;
    if (request.headers['content-type'] !== 'image/png') return 415;
    if (Number(request.headers['content-length']) > limit) return 413;
    const transfer = { ...owner, received: 0 };
    receiving.add(transfer);
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        transfer.received += chunk.length;
        if (transfer.received > limit) return 413;
        chunks.push(chunk);
        if (chunks.length === 1 && pause) await pause;
        if (response.destroyed) return 400;
      }
      const bytes = Buffer.concat(chunks);
      if (bytes.length <= signature.length || !bytes.subarray(0, signature.length).equals(signature)) {
        return 415;
      }
      const denied = check();
      if (denied) return denied;
      const here = attachments.filter(matches(owner));
      if (here.some(item => item.id === id.data && !item.bytes.equals(bytes))) return 400;
      // An interrupted request and a replacement can cross in flight. Identical
      // bytes on one order always name one attachment, even across sessions.
      const existing = here.find(item => item.bytes.equals(bytes));
      if (!existing) attachments.push({ ...owner, bytes, id: id.data });
      return { upload: id.data, id: existing?.id ?? id.data };
    } catch (error) {
      if (!request.destroyed) throw error;
      return 400;
    } finally {
      receiving.delete(transfer);
    }
  }
  return { attachments, receiving, list, accept };
}
