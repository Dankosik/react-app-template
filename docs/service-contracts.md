# Connecting a service

This is an integration guide. The sample reads a static catalog and saves browser-local reviews. It has no identity service or remote write path. See the [roadmap](roadmap.md) for planned integrations.

## Start at the HTTP boundary

Prefer same-origin requests. A gateway can route API and login paths to the service before falling back to the application document. Keep public marketing pages independently deployable. Never send a missing API request to the client router.

Use the service's published contract. For OpenAPI, generate TypeScript declarations with openapi-typescript and bind them with openapi-fetch. Regenerate in CI when either side changes. Generated types check callers at compile time. Decode untrusted responses, browser storage and URL values at runtime before depending on them. Keep custom streaming or binary responses on ordinary Fetch when that is clearer.

Budget the whole operation, including body reads. Propagate cancellation. Check transport status before treating a body as successful. Use a documented problem code with the HTTP status for recovery. Keep private details and credentials out of user messages and diagnostics.

## Exercise a protected read

[Dispatch](../fixtures/dispatch/) is an independent work-order example. Its disposable service owns the [OpenAPI contract](../fixtures/dispatch/tests/service/openapi.yaml). Alex can read North and South. Blair can read South only. Each workspace has its own order 42. The public landing page makes no requests to the service.

After [installing the local tools](development/contributing.md), run these from the repository root.

```sh
pnpm check:dispatch
pnpm check:fixture dispatch
pnpm exec playwright test -c .fixtures/dispatch
```

The [browser journeys](../fixtures/dispatch/tests/browser/) open `/workspaces/north/orders/42` signed out, sign in, reload and change workspace and account. Use Playwright's `--debug` option on a single test to step through the running product. Each [withDispatch](../fixtures/dispatch/tests/service/dispatch.ts) scenario opens a fresh loopback port, handles `/api` and `/auth` and forwards static reads to Caddy. Both use `service.origin`. The listener closes on success and failure. Keep the synthetic login, accounts, service and fault controls out of your deployed application.

### Adopt the typed reader

1. Point the generation script at the service schema and the adopter's output path. Run `pnpm generate:dispatch` and commit [the generated declarations](../fixtures/dispatch/src/product/dispatch.d.ts) with the schema change. CI runs the generator's read-only drift check through `check:fixtures`. To try a breaking change in a disposable copy, add a required string property to `Order`. Expect drift before generation and decoder type errors after generation. Update the service responses, product decoder and tests, then regenerate again and check for a clean diff.
2. Bind `createClient<paths>` as in [orders.ts](../fixtures/dispatch/src/product/orders.ts). Pass the method, typed path parameters, headers and Fetch options directly. [readApi](../src/platform/read-api.ts) accepts a request using the combined signal, a runtime decoder and a deadline. Its JSON contract accepts HTTP 200 and `application/json`. Dispatch also verifies the requested workspace and number. Its problem decoder requires the documented HTTP status, matching body status, code and title shape. Unknown replies, transport failure, cancellation and timeout stay distinct. Show product copy only.
3. Use the [public status test](../fixtures/dispatch/tests/orders.test.ts) to start without a session. For simple static reads, keep [readJson](../src/platform/read-json.ts). The typed client, code generator and test service can all be [removed](building-an-app.md#try-the-replacement-before-adopting-it).

## Sessions and visibility

The server owns identity and checks resource permissions on every protected operation. A browser session integration can use an opaque, host-only, Secure, HttpOnly cookie. The service must also enforce its origin and CSRF policy. Keep access and refresh tokens out of JavaScript storage.

Dispatch uses the Nilshift browser lifecycle as an example. Adapt [session.ts](../fixtures/dispatch/src/product/session.ts) to the real mount paths, account shape and CSRF requirements. A redirect-based login starts a document navigation and can lose in-memory work. Warn before leaving. Dispatch instead selects a synthetic account with `POST /auth/login` in place. It stays on the validated route and ignores arbitrary return targets. `GET /auth/session` confirms the principal or a documented signed-out response. An unavailable lookup offers retry. Only a 204 confirms `POST /auth/logout`. An unconfirmed change triggers another lookup.

[requestSession](../src/platform/browser-session.ts) uses same-origin Fetch with a deadline and refuses redirects. The fixture uses Chromium's loopback origin with a Secure, HttpOnly, SameSite=Strict host cookie. Unsafe requests require the exact Origin, a custom CSRF header and same-origin fetch metadata when present. The service allows no cross-origin access. It resolves membership from the cookie on every protected read. The expected-principal header guards against an intervening cookie switch. It grants no permissions.

### Own the active visit

[The loader and screen](../fixtures/dispatch/src/product/reads.ts) share query options. The collection key includes principal and workspace. Detail adds the order number. Add filters and any other data dependencies to these keys as the product changes. The router retains no order snapshot. The session observer stays mounted across workspace changes while the editor is keyed by workspace and order. The screen keeps confirmed data through a temporary refresh failure and offers retry. A fresh visit, including Back, retires old reads and looks up the session again.

[Tab events](../src/platform/session-events.ts) signal that authority may have changed. Recheck on resumption, history restoration and account changes. Only the service can grant access. Concurrent expiry reports lead to one sign-in screen. A draft note survives expiry only in the same editing session and becomes visible after the same account has regained access to the order. Sign-out, denial, account change, leaving the order and reload discard it. A denial offers a workspace change or an access check. Dispatch has no order writes or persistent drafts.

### Reproduce failures

The test process records methods and paths in `service.requests` and the receiver's principal and status in `service.decisions`. Queue `service.nextReply({ path, fault: 'problem' })` for HTTP 503 or use `invalid` for a malformed success. Supply `beforeRead` to hold authorization or `waitFor` to hold an already selected response after its first bytes. Resolve the promise to continue. Call `service.expire()` to invalidate sessions, `service.revoke('north', '42')` to deny one resource or `service.rename('north', '42', title)` to change the next snapshot. These are local simulations. No hosted provider or production permissions are exercised.

## When a save is uncertain

| What the caller observed | Safe next action |
| --- | --- |
| Validation rejection | Retain permitted edits and identify the affected control |
| Conflict with a newer version | Read the new version and let the user reconcile |
| Confirmation followed by a failed refresh | Report the confirmed result and retry only the read |
| Durable acceptance of background work | Follow the receipt within a bounded wait and distinguish acceptance from completion |
| Timeout, cancellation or lost reply | Resolve the existing operation using the service's documented recovery path |
| Missing guarantees for replay | Keep the outcome unknown and avoid an automatic replacement write |

An idempotency key belongs to a single intent within its caller, tenant and validity window. Where supported, reuse the original key, preconditions and payload for a permitted replay. A new deliberate action gets a new identity. A disabled button only prevents some duplicate gestures. The service must guarantee the business effect.

Verify the journey against a controlled service before claiming integration. A browser fixture can show how the UI responds to a lost reply. Only the operation owner can establish how many writes committed.
