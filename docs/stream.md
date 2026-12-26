# Watch order changes

Open the Dispatch queue or a work order and choose **Watch orders**. The first connection refreshes the current view. An edit in another browser updates the visible rows or order heading automatically. An open editor keeps its draft and original version. A conflicting save still needs [explicit reconciliation](service-contracts.md#edit-an-order).

## Adopt

Use [subscribe](../src/platform/event-stream.ts) in an effect scoped to the authorized view. Return its cleanup to stop the browser's EventSource, remove listeners and cancel the connection deadline. Choose the endpoint, event name, deadline, retry budget and callbacks in the product. A single subscription can serve multiple reads in that view.

[OrderStream](../fixtures/dispatch/src/product/stream.tsx) connects to `GET /api/workspaces/{workspace}/events`. The [gateway](../fixtures/dispatch/tests/service/dispatch.ts) verifies the same-origin session cookie and workspace membership. Native EventSource cannot set the expected-principal header. No credentials or principal appear in the URL. The [fixture stream](../fixtures/dispatch/tests/service/stream.ts) sends only an `orders-changed` event with a positive workspace sequence number. Session replacement, expiry or logout closes its streams. Revoking a resource signals a workspace change.

The sequence suppresses duplicate and older notices within one connection. A new notice, an undecodable sequence or any successful open triggers fresh [authorized reads](../fixtures/dispatch/src/product/reads.ts), including the expected-principal header. Only the exact active page or the detail and its count are refreshed. A pre-existing read can predate the change, so cancel it even when its first response is pending. The query cache owns the snapshots. A receipt, upload or draft has a separate lifetime.

## Recover

Dispatch warns about stale data on interruption. The service requests a one-second retry delay. Each watch allows one automatic reconnect and up to ten seconds per connection attempt including that delay. An exhausted budget, timeout or terminal browser error closes the stream and offers **Reconnect**. EventSource errors lack HTTP status, so the final failure also triggers an authorized read to detect expiry or denial. An ordinary failed read keeps its own **Try again** action. **Refresh** works independently.

**Stop watching**, leaving the view, switching workspace, hiding the tab or losing access ends this watch. Start another watch after returning. No cursor persists. A quiet connection alone cannot prove freshness. This loopback example assumes timely disconnect detection and ordered notices from one service. Validate proxy buffering, idle timeouts and the service's delivery guarantees before adoption.

## Verify or remove

Run `pnpm check:fixture dispatch` and `pnpm exec playwright test -c .fixtures/dispatch stream.spec.ts`. The [browser checks](../fixtures/dispatch/tests/browser/stream.spec.ts) exercise a second browser, late data, duplicate notices, interruption and access changes. Use `service.stream.disconnect()` to break real connections and `service.stream.available = false` to refuse new ones. Inspect `service.stream.active()` and `service.requests` in the test process.

To omit SSE, remove the Stream property and import from the [Dispatch composition](../fixtures/dispatch/src/product/integrations.tsx), then remove the unused subscription, endpoint, notifications and tests. No additional package or origin permission is required. Verify ordinary refresh and check the emitted modules and browser traffic for any remaining stream code or requests.
