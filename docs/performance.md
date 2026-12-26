# Measure a journey before splitting code

Dispatch keeps search validation, page sizes and [protected reads](../fixtures/dispatch/src/product/reads.ts) in the entry. The [queue route](../fixtures/dispatch/src/product/router.tsx) starts its session check and [screen import](../fixtures/dispatch/src/product/queue-search.ts) independently. Opening an order still needs the workspace count. It can skip the queue renderers, including the table, virtualizer and their styles.

## Repeat the observation

Use the [local tools](development/contributing.md), a production build and one browser worker.

```sh
pnpm check:fixture dispatch
pnpm exec playwright test -c .fixtures/dispatch performance.spec.ts --workers=1 --reporter=list
```

The [browser check](../fixtures/dispatch/tests/browser/performance.spec.ts) runs in `pnpm test:fixtures` as well. Add `--repeat-each=7 -g 'direct detail'` to the browser command for seven pairs. Each pair prints two JSON records with milliseconds and resource sizes in bytes. Use the same test and browser for both builds. For a historical comparison copy the spec into the older disposable build after running its fixture command.

* **Cold** starts with a new browser context. Sign in as Alex through the loopback HTTP service before navigating. The login itself is outside the measurement.
* **Warm** repeats the document navigation in the same context. The app creates a fresh query client. HTML requires revalidation, fingerprinted assets are immutable and service responses use `no-store`. No Playwright interception runs during timing.
* **Detail** measures navigation start to the draft field appearing on North order 42. Check that the field is editable and the workspace count reaches 1,001. Follow **Dispatch** to the home page.
* **Queue** measures activation of **Open North queue** to the first order link appearing on the 25-row page. **Virtual** measures changing **View** to **Long list** until the first virtual link appears on the 500-order page. **End** measures keydown on that link to focus reaching order 1498. The check also verifies that link enters the viewport.

Browser events and a mutation observer mark DOM changes. These timings include scheduling and rendering up to the observed changes. Paint, server CPU time and field performance remain unmeasured.

## Observed trade-off

Compare the eager Dispatch product at `3290f34` with the full Dispatch fixture including recovery. Both used Chromium 161.0.8219.4 at 1280 × 720, English, loopback HTTP and no throttling. Six rounds of eager, split, split, eager gave twelve cold and twelve warm observations per build. Values are medians in milliseconds. The service columns show individual browser request durations, including transport. The order and count reads overlap.

| Product build | Assets | Detail | Queue | Virtual | End | First session GET | Order GET | Queue page GET | Long page GET |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Eager | Cold | 48.3 | 12.2 | 8.1 | 0.9 | 1.2 | 1.3 | 1.7 | 1.4 |
| Split with recovery | Cold | 55.1 | 16.0 | 8.5 | 0.8 | 1.3 | 1.7 | 1.9 | 1.5 |
| Eager | Warm | 21.5 | 9.7 | 6.1 | 0.6 | 1.0 | 0.9 | 1.1 | 1.4 |
| Split with recovery | Warm | 22.9 | 10.5 | 6.2 | 0.7 | 0.9 | 1.2 | 1.3 | 1.4 |

The combined build took longer at the median. Cold detail ranged from 42.9 to 94.6 ms eager and 40.6 to 131.9 ms split. To isolate the import, repeat the negative control below with the timing test instead of the module assertion. With the same gateway and recovery UI in both copies, eight alternating pairs gave cold medians of 51.3 vs 52.5 ms for detail and 13.7 vs 12.9 ms for the queue. An earlier seven-pair comparison before adding recovery gave 49.1 vs 48.7 ms for cold detail. These runs show no consistent speedup.

| Cold journey | Emitted files and bytes | Observed requests through the action | Encoded body bytes |
| --- | ---: | --- | ---: |
| Minimal, **Add one** at `/session` | 3 · 316,318 | HTML, JS, CSS | 106,241 |
| Proofroom, open **Solar Drift** at `/` | 7 · 548,366 | HTML, JS, CSS, catalog, Latin font | 200,477 |
| Dispatch eager, through **End** | 4 · 633,196 | HTML, entry JS and CSS, six service reads | 701,614 |
| Dispatch split with recovery, through **End** | 6 · 637,439 | Same requests plus queue JS and CSS at queue navigation | 704,872 |

Count files under each `dist/`. For cold browser figures sum `encodedBodySize` in Navigation and Resource Timing entries. These counts exclude headers. Minimal and Proofroom used Caddy directly with compression. Dispatch's local gateway does not forward Accept-Encoding, so the static bodies arrived uncompressed. The extra Proofroom font and icon had no timing entries in this run. Neither English Dispatch run requested the German catalog.

Dispatch entry JS and CSS dropped from 570,165 to 518,285 bytes. First queue navigation added 53,571 bytes of JS and 1,567 bytes of CSS. Following the entire path cost 3,258 additional body bytes. The browser reported zero transfer for warm fingerprinted assets. The six service reads still transferred 130,922 body bytes. The new gateway forwards the document validator, saving the 527-byte HTML body on a 304.

Keep the deferred route in the isolated Dispatch example for the smaller detail transfer and the release exercise. Proofroom and Minimal retain their existing entry paths. Measure the trade-off on the product's own network before adopting it.

## Browser validation cost

The queue measurements above predate the move to [Zod Mini](building-an-app.md#decode-browser-inputs). With the same dependencies as `4ef038d`, switching the client schemas reduced the full Dispatch entry from 516 kB to 458 kB of minified JavaScript. Vite's gzip estimate fell from 157 kB to 142 kB. Restoring just the classic Zod import in `session.ts` brought the entry back to 516 kB.

Run `pnpm check:fixture dispatch` and inspect the entry sizes and module list after changing validators. The [build check](development/contributing.md#check-browser-validators) detects classic Zod in any chunk regardless of size.

## Keep the regression visible

The checks locate `/product/queue.tsx` under its `assets/queue-*.js` heading in `.fixtures/dispatch/.checks/modules.txt`. The table, virtualizer and queue styles must stay with the deferred screen. Keep the corresponding JS and CSS together when [retaining a release](delivery.md). The module list stays outside the public directory.

The browser verifies that detail skips both assets. With the queue script held, a fresh session check and one authorized list read still succeed. Switching workspace cancels the previous read. If the screen import fails, **Reload queue** deliberately retries the document at the same filtered URL. A failed data read has its own **Try again** action.

For a negative control in the disposable copy, add `import * as eager from './queue'` to `.fixtures/dispatch/src/product/queue-search.ts` and change the screen query function to `async () => eager`. Run `pnpm exec vite build .fixtures/dispatch` and repeat the browser command with `-g 'skips queue'`. The module assertion should find the queue in the entry and fail. Run the two original commands to restore and verify the split build.

To omit this boundary, import the desired screen directly, remove the screen query and its prefetch, and update any action that loads that screen before navigation. Keep the protected loader, scoped data options and access checks. Choose the renderers and page sizes in the [product](service-contracts.md#choose-the-presentation).
