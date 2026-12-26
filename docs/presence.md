# Show who is viewing an order

Open South order 42 as Alex and Blair in separate browser contexts. Choose **Join room** on each detail. Each participant sees both names within a renewal cycle. Joining another tab with the same account counts once. **Leave room** closes that socket. The list is advisory. Editing and permissions remain independent.

## Adopt the connection

Mount [Presence](../fixtures/dispatch/src/product/presence.tsx) inside an authorized detail keyed by account and resource. Pass its session recovery callback. Dispatch unmounts the detail when changing account, room or visibility. Rejoin explicitly after a new authorization check. Keep participant names in the mounted view and order snapshots in the query cache.

[watchPresence](../src/platform/presence.ts) opens a browser WebSocket, sends a repeatable join frame on connection and renewal, and clears listeners, deadlines and retries on disposal. Supply the endpoint, timing, frame, snapshot validator and retry decision. A valid snapshot must belong to this order, include the viewer and contain unique known identities. Only accepted snapshots renew the client deadline. A malformed or late frame cannot replace the last valid list.

The [loopback service](../fixtures/dispatch/tests/service/presence.ts) accepts upgrades at `/api/presence` from its exact origin. On each join or renewal it checks the handshake cookie against the current session, verifies the expected principal and authorizes the order before returning a snapshot. Missing or changed sessions close with 4401. Denial closes with 4403. Either withdraws the protected view without reconnecting. Use a secure WebSocket endpoint behind an upgrade-capable gateway outside loopback.

## Interrupt and recover

The fixture renews once a second. A silent socket expires on the service after three seconds. A disconnect or five seconds without a valid snapshot clears the visible list. Dispatch allows two automatic reconnects per explicit join, after 750 ms and 1,500 ms. **Join room** starts a fresh budget after exhaustion. Choose production timing, identity disclosure and multi-server membership policies with the service owner.

Run `pnpm check:fixture dispatch`, then `pnpm exec playwright test -c .fixtures/dispatch presence.spec.ts`. The [browser checks](../fixtures/dispatch/tests/browser/presence.spec.ts) interrupt a real connection, switch rooms, inject invalid frames and exercise logout and revocation. The [service check](../fixtures/dispatch/tests/service/presence.test.ts) covers origin rejection and teardown.

To omit presence, remove the JSX, import, associated modules and tests, and detach the upgrade handler from the fixture. Drop `ws` and `@types/ws` when no test service uses them. Check the emitted modules and scripts and watch browser socket creation while opening an order. Ordinary HTTP reads and edits need no socket or event stream.
