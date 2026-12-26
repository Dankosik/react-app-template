# Switch and roll back a static application

The [single-build preview and container](delivery.md) serve one `dist/`. An operator with a tab open before an upgrade can request an old chunk for the first time hours later. A browser cache cannot supply a file it has never seen. Keep a shared set of immutable assets across the document switch.

## Reproduce the overlap

After [installing the local tools](development/contributing.md), run these commands from the repository root.

```sh
pnpm check:fixture dispatch
pnpm exec playwright test -c .fixtures/dispatch releases.spec.ts
```

The [fixture build](../scripts/check-fixture.mjs) leaves release A in `.fixtures/dispatch/dist/`. It changes the document title and the deferred queue heading in a disposable source copy and runs Vite again. Release B lives in `.fixtures/dispatch/.checks/release-b/dist/`. Each output has its own entry script and queue chunk. Module inventories, tests and switching controls stay outside both static outputs.

The [browser tests](../fixtures/dispatch/tests/browser/releases.spec.ts) run both directions with fresh browser contexts. A signed-in tab opens North order 42. After the switch a second tab opens the same link. Neither tab has requested the queue script. Both visit **Dispatch**, open the North queue and filter for 42. Check the document and script bytes against each build, the immutable responses and the headings **Pending orders** and **Pending orders (B)**. The reverse case starts on B so a previous queue visit cannot conceal a broken rollback.

For a failure control, insert `releases.retireQueue(before)` immediately after `releases.activate(after)` in the generated `.fixtures/dispatch/tests/browser/releases.spec.ts`. Run the browser command with `-g 'A to B'`. Expect the first tab's script request to return 404. Rerun both commands above to restore the copy and confirm success.

## Publish one document

The [local host](../fixtures/dispatch/tests/browser/releases.ts) creates a private directory per test. It runs the [reference Caddy configuration](../deploy/Caddyfile) on loopback. A single [Dispatch service](../fixtures/dispatch/tests/service/dispatch.ts) owns the browser origin, sessions, orders, receipts and all `/api` and `/auth` routes across both builds. It forwards static GETs and document validators to Caddy. Only the test process can switch versions.

1. Keep both complete build outputs read-only. The example uses one publishing process and a filesystem supporting hard links and atomic rename. Link every fingerprinted file into `site/assets/` before exposing its document. Reuse an existing path only for identical bytes.
2. Leave `site/index.html` in place until preparation succeeds. The test plants an incomplete B asset. Publication stops, A still validates with HTTP 304 and its queue remains available. Removing the bad upload and repeating preparation makes B's chunk available while A still owns navigation.
3. Copy the new HTML outside the served directory on the same filesystem. Rename it over `site/index.html`. The document requires revalidation. A request with the prior ETag receives the new HTML with HTTP 200. Preserve validators that distinguish document revisions at your edge. Test conditional requests through every cache.
4. To roll back, prepare A's assets again and switch back to its saved HTML. Keep B's chunks available for B tabs. Reversing the HTML cannot undo a write or restore an incompatible service contract. Keep both clients' API, authentication and receipt semantics working for the overlap.

On object storage, verify a complete upload before updating the current document. Check the serving edge for every dependency, including lazy chunks and CSS. Keep asset misses as real failures without immutable caching. Serve the shell only for application document navigation. Replacing a single container needs a separate retention mechanism if older tabs must keep working.

## Retire a release

Retain the exact HTML, all transitive assets and an inventory associating each build with its source revision, entry, asset names and checksums. Record deployment order, the current and rollback targets and compatible service versions. Keep this operational metadata private. The local example uses the two original output directories as the inventory.

The release owner chooses the overlap with the product and service owners. Consider open and suspended sessions, remaining traffic to older resources, cache behavior, the consequences of losing a draft and the rollback commitment. Remove a file only after every release referencing it has left the supported session and rollback windows. An asset cache lifetime is insufficient evidence of this point.

Locally the overlap lasts for the test. An explicit `retireQueue('A')` while B is active simulates a tab beyond that window by unlinking only A's queue script. The saved A build remains available for emergency restoration. Re-activating A restores the missing file before switching HTML. Test teardown removes the private site. To omit the example, remove the second build step and its release and recovery tests together. The standard preview and container have no dependency on this setup.
