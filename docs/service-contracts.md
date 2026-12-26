# Connecting a service

This is an integration guide. The sample reads a static catalog and saves browser-local reviews. It has no identity service or remote write path. See the [roadmap](roadmap.md) for planned integrations.

## Start at the HTTP boundary

Prefer same-origin requests. A gateway can route API and login paths to the service before falling back to the application document. Keep public marketing pages independently deployable. Never send a missing API request to the client router.

Use the service's published contract. For OpenAPI, generate TypeScript declarations with openapi-typescript and bind them with openapi-fetch. Regenerate in CI when either side changes. Generated types check callers at compile time. Decode untrusted responses, browser storage and URL values at runtime before depending on them. Keep custom streaming or binary responses on ordinary Fetch when that is clearer.

Budget the whole operation, including body reads. Propagate cancellation. Check transport status before treating a body as successful. Use a documented problem code with the HTTP status for recovery. Keep private details and credentials out of user messages and diagnostics.

## Sessions and visibility

The server owns identity and checks resource permissions on every protected operation. A browser session integration can use an opaque, host-only, Secure, HttpOnly cookie. The service must also enforce its origin and CSRF policy. Keep access and refresh tokens out of JavaScript storage.

For Nilshift the browser authentication handler can own sign-in, session lookup and sign-out. Verify the actual mount paths and response shapes in the adopting service. Browser sessions and bearer-only operations have different contracts. Choose the correct endpoint for the browser.

On session expiry, stop displaying protected results and offer reauthentication. Preserve only drafts allowed by product policy and restore them only to the same authorized identity. A denial of permission is a separate outcome. On account or workspace changes, isolate cache entries and late responses. A route check improves navigation while the service remains responsible for authorization.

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
