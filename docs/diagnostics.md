# Report a failure

[Dispatch](../fixtures/dispatch/src/product/diagnostics.tsx) offers **Send error reports until reload** at the bottom of the page. Reporting starts off. Consent belongs to this document across navigation and account changes. Clearing the checkbox stops the query subscription, cancels pending requests and removes the last reference. Reloading starts a new document. A request that reached the receiver cannot be recalled.

The browser sends a same-origin JSON POST to `/api/diagnostics`. A report has exactly three fields.

| Field | Dispatch value |
| --- | --- |
| `release` | `dispatch-6`, a public label for the fixture |
| `category` | `route-failure` for a caught route error, `orders-unavailable` or `orders-denied` for a recognized order query failure, or `stream-interrupted` when the product connects its stream callback |
| `reference` | A new random UUID for this attempt. An operator can read it to a maintainer who can look up the report if it arrived. |

The [reporter](../src/platform/diagnostics.ts) accepts a category from a fixed list. Route parameters, URLs, query keys, identities, error objects, response details and draft text have no place in that call. Fetch omits credentials and the referrer and refuses redirects. The receiver can still see the source address and browser headers. Review access logs and retention as well as payloads.

## Adopt or remove

1. Choose a first-party receiver, a public build label and a fixed set of categories. Pass these constants and an `AbortSignal` to `createReporter`. Serve the application in a secure context for `crypto.randomUUID`. Decide who can opt in, how long consent lasts and how the receiver validates, limits, protects and deletes reports.
2. Subscribe only while enabled. Dispatch connects a [router](../fixtures/dispatch/src/product/router.tsx) error boundary and the query cache once per application. A product can also call the reporter from an operation it owns. Skip cancellation and expected workflow states. Keep reporting outside the observed query client.
3. Keep recovery independent. The reporter returns an attempt reference when it starts delivery. It never waits for confirmation, queues work or retries. A three-second deadline bounds a stalled request. On disable or teardown remove subscriptions and abort the signal. No diagnostic state goes to browser storage.
4. To omit reporting, remove the product import, consent UI, route callback and any operation callbacks together. Delete the unused product and platform sources, receiver and dedicated tests. This integration needs no new package, permission or connection origin.

## Check the local receiver

Run the [Dispatch build](development/contributing.md#run-a-single-product) followed by `pnpm exec playwright test -c .fixtures/dispatch diagnostics.spec.ts`. The [browser checks](../fixtures/dispatch/tests/browser/diagnostics.spec.ts) return to a malformed link with Back and interrupt an authenticated refresh. They inspect the destination, headers and body at the [loopback receiver](../fixtures/dispatch/tests/service/diagnostics.ts). Only synthetic test requests are kept in memory for the scenario. Rejected and stalled reports exercise retry, access recovery and disabling consent.
