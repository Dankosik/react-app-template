# Recover an open tab

Start with [asset retention and rollback](delivery.md). Recovery covers a late miss after the host retires a resource. It cannot repair an unavailable service or rescue a document that never started.

## Keep the order open

From a Dispatch detail page, choose **Open queue**. [The action](../fixtures/dispatch/src/product/actions.tsx) requests the same [deferred screen](../fixtures/dispatch/src/product/queue-search.ts) as the router. It keeps the order mounted and waits to change routes. **Stay on this order** cancels the transition, including while loading. An already requested module can still finish downloading.

* If the module loads, the action checks the current order draft, note, visit instructions and receipt reference. A clean order can leave immediately. Unsaved work requires **Discard and open queue**, even if typing began during the load.
* If loading fails, keep editing or copy the work somewhere permitted. Tab from **Stay on this order** to **Discard and reload queue** to lose that work deliberately. With no draft or reference the action reads **Reload queue**. Reconnect before using it. A full navigation opens the validated workspace queue and checks the session and permissions again.
* A pending or uncertain visit holds the transition until the request resolves or the user [recovers it](service-contracts.md#request-and-track-a-visit). Once accepted, copy the reference before leaving. Reopen the original order as the same principal and paste the reference into **Receipt reference**. **Open receipt** only reads the result. Leaving cannot cancel a submitted change. Check with the operation owner if recovery is unavailable.

This policy applies to **Open queue**. Closing the tab, using browser reload or leaving through another link can still clear local work. Drafts, replay keys and references stay in memory. Confirmed sign-out, denial or a different account clears the order session. Choose which work your product can retain and how to acknowledge loss.

## Identify a changed build

[hasChangedEntry](../src/platform/recovery.ts) compares the loaded module script source with the one in a fresh copy of the public HTML. Serve one external module entry with a fingerprinted URL in the same shell at `/` and at every application route. The check requests `/` with `Accept: text/html`, bypasses the browser cache and omits cookies and referrer. Dispatch supplies a ten-second deadline and cancels the check when the user stays or leaves the screen.

Only a different entry establishes a version change. It may be a rollback. A missing or ambiguous entry, unchanged URL, redirect or network failure leaves the cause unknown. A different shell alone cannot establish why a load failed. Dispatch performs one check per failed queue opening from an order. It never polls for updates or reloads automatically. An ordinary API failure uses its own read retry.

## Adopt and verify

Keep the probe independent of routing. Supply your own loading boundary, cancellation, draft signals, messages and authorized destination. If the shell varies by user or has multiple entries, use a host-owned version signal instead. To omit old-tab handling, remove `OpenQueue`, its imports and its child callback inside `Visits`. Drop the corresponding translations and probe after the last caller. The ordinary queue route still works independently. [The editor-only control](../fixtures/dispatch-edit/src/product/actions.tsx) omits this action.

Run the [browser scenarios](../fixtures/dispatch/tests/browser/old-tab.spec.ts) in a local copy with the [required tools](development/contributing.md).

```sh
pnpm check:fixture dispatch
pnpm exec playwright test -c .fixtures/dispatch old-tab.spec.ts
```

The local release test retires an unfetched queue script and expects an HTTP 404. Chromium offline mode and a routed request interruption exercise the same UI without a version change. The service test returns a real 503 from the loopback API. To check the typing regression in a disposable copy, remove the dirty check in the successful-load callback. The delayed-load test must fail when the action silently leaves.
