# Building an app

## Start with one action

Write down who opens which link, what they can change, who confirms success and how they recover if the response never arrives. Choose a first journey small enough to verify from a clean browser. A booking editor might open a filtered calendar, reschedule one slot and show a conflicting update without discarding the user's proposal.

## Replace Proofroom in an independent copy

1. Copy the tracked tree into a new repository. Keep the license and choose your own package identity, application origin and release owner. Run the [local checks](development/contributing.md) once while the sample is intact.
2. Replace `src/product/` as a unit. Keep the document and bootstrap small. Point them to your router, theme and assets and update the browser title, icon, language and no-script message. The platform never discovers a product by scanning directories.
3. Define the first route with TanStack Router. Pass the application query client into the routing context. Decide which values belong in links. Validate those inputs and exercise direct entry, Back and reload.
4. Define query options next to the feature that knows the data. A loader can start a read before rendering. Use the same options in the screen. Include every visibility boundary and data dependency in the key. Set freshness for this resource. The immutable sample catalog is an unusual case.
5. Give the primary action a real result. Confirm success only after the chosen authority acknowledges it. Keep loading, failed load, empty result and failed refresh distinguishable. Make keyboard focus land somewhere useful when a successful change removes a row.
6. Replace `tests/browser/proofroom.spec.ts` with product journeys. Keep `tests/platform/` and `tests/browser/delivery.spec.ts`. Check the build and requests for leftover artwork, fonts or data. Remove the sample's storage code without clearing anyone's browser data.

## Decode browser inputs

Use the `zod/mini` export of the installed `zod` package for client schemas. Keep validation next to the code that knows what a URL, stored draft or service response means.

```ts
import * as z from 'zod/mini';

const page = z.int().check(z.positive());

export function currentPage(input: unknown) {
  const result = page.safeParse(input);
  return result.success ? result.data : 1;
}
```

Choose recovery per input. [Dispatch search](../fixtures/dispatch/src/product/queue-search.ts) can drop an invalid filter. The [order reader](../fixtures/dispatch/src/product/orders.ts) rejects a reply for the wrong workspace. Use the parsed value and show product copy on failure. Mini's thrown errors do not pass an `instanceof` check against classic Zod's `ZodError`.

Tests and local services can still import `zod`. Keep those imports out of browser dependencies, including shared schemas and lazy screens. The [build check](development/contributing.md#check-browser-validators) also accepts products that ship no validator.

## Try the replacement before adopting it

[Minimal](../fixtures/minimal/) supplies its own `index.html`, `src/main.tsx`, `src/product/` and `tests/`. Its browser tests inspect the emitted files and exercise `/session`. Press Tab, then Enter or Space to increment the counter. Reloading resets it. There is no backend or saved review state.

After installing the [local tools and dependencies](development/contributing.md), run this command from the repository root.

```sh
pnpm verify:fixture minimal
```

The [copy script](../scripts/check-fixture.mjs) lints the selected inputs and recreates `.fixtures/minimal/` with the platform, shared checks and configuration. It runs TypeScript, Vitest and Vite using the root installation. Playwright serves that copy's `dist/` through Caddy. Root `dist/` stays intact. For a failure check, move `.fixtures/minimal/src/main.tsx` aside and run `pnpm exec vite build .fixtures/minimal`. Expect a missing entry error. Repeat the command above to restore the copy.

To try another product, copy `fixtures/minimal/` to `fixtures/<name>/`, replace its four inputs and run `pnpm verify:fixture <name>`. Use a lowercase name starting with a letter, with digits and hyphens allowed. Add the name to the copy script's registered list when ready for both CI phases. Keep partial inputs such as `dispatch-english` and `dispatch-controls` out of that list. Remove the entry and its source and generated directories to retire a product.

For a service-backed product, follow the [Dispatch adoption path](service-contracts.md#exercise-a-protected-read). Its [action imports](../fixtures/dispatch/src/product/actions.tsx) show where the product chooses its editing and visit capabilities. Compare the [editor alone](../fixtures/dispatch-edit/src/product/actions.tsx) and [ordinary reads with a local note](../fixtures/dispatch-readonly/src/product/actions.tsx). Each version uses the same order reader and sign-in flow. The [fixture checks](development/contributing.md#run-a-single-product) build and run all three.

To omit a capability, remove its import, state and JSX together. Delete the unused feature source, including its CSS, tests and platform helpers. Remove `@tanstack/react-form` once the last complex editor is gone. Simple forms can keep native controls and React state. If retiring Dispatch, remove its controls, generation and drift commands, registrations, overlay and second-release logic in `scripts/check-fixture.mjs` and the generated file exclusion in `biome.json`. Drop `openapi-typescript` and `openapi-fetch` when no remaining product uses them. Proofroom and Minimal import none of this wiring.

For [server-paged navigation](service-contracts.md#open-a-shared-queue), copy the route, scoped query and ordinary list pattern. Choose the fields that can safely travel in a link. The [read-only control](../fixtures/dispatch-readonly/src/product/queue-views.ts) uses just the ordinary list. The [editor control](../fixtures/dispatch-edit/src/product/queue-views.ts) adds the table. Remove a view by deleting its [renderer import and registration](../fixtures/dispatch/src/product/queue-renderers.ts), [view metadata](../fixtures/dispatch/src/product/queue-views.ts), TSX, CSS and dedicated tests. Drop `@tanstack/react-virtual` when the last virtual view is gone. Update the build assertions to match and verify the ordinary route directly.

## Split a route and protect an open edit

Measure the direct link and the first action on the deferred screen together. The [Dispatch measurements](performance.md) compare a cold browser with a second visit that can reuse fingerprinted assets. Keep route validation and the protected data loader available at entry. Check both the emitted files and actual requests before adopting a split.

The [order actions](../fixtures/dispatch/src/product/actions.tsx) let a user try **Open queue** while an edit is still on screen. The product decides which drafts require acknowledgement, when a pending request needs attention and where to go after a reload. [Recovery](recovery.md) explains how to check for a changed document after a module failure. The [editor-only build](../fixtures/dispatch-edit/src/product/actions.tsx) omits this handoff and still opens queue links. Remove the action, its messages and tests, then drop the [entry check](../src/platform/recovery.ts) when no caller remains.

A split also changes the [host contract](releases.md). Keep old files available while they may be referenced. A host that serves one image at a time must provide asset retention separately. The two-build exercise belongs to the Dispatch fixture and can be removed with it.

## Choose Dispatch integrations

Start from the [basic composition](../fixtures/dispatch-controls/basic.tsx) and [English copy](../fixtures/dispatch-english/src/product/locale.tsx). Compare the [connected product](../fixtures/dispatch/src/product/integrations.tsx) with each [single addition](../fixtures/dispatch-controls/). These imports belong to Dispatch. A different product can use each platform function directly.

| Guide | Reuse | Supply in the product and service |
| --- | --- | --- |
| [Localization](localization.md) | Isolated i18next catalog and form message rendering | Languages, messages, preference, fallback and display conventions |
| [Upload](upload.md) | One active raw file POST, cancellation and receipt handling | Format and size checks, authorization, duplicate policy and reconciliation |
| [Download](download.md) | Bounded file validation and browser handoff | Allowed bytes, media type, filename and authority |
| [Order stream](stream.md) | EventSource lifetime and retry budget | Scoped notifications and which authorized snapshots to refresh |
| [Presence](presence.md) | WebSocket lifetime, renewal and reconnect | Room membership, message validation, expiry and display labels |
| [Diagnostics](diagnostics.md) | Limited first-party reports | Consent, categories, release, destination and retention |

Omit a tool by removing its import and JSX from the composition. Omit the stream or diagnostics by dropping its import and property there. Remove the corresponding [German messages](../fixtures/dispatch/src/product/integrations-de.ts), dedicated handlers, tests and unused dependencies. The [English-only variant](localization.md#check-both-paths) drops the second catalog entirely. The reference test service supports every variant on loopback. It never ships to browsers. Remove `ws` and `@types/ws` when retiring its presence endpoint. Remove `i18next` together with the catalog helper and tests after the last localized product is gone.

To try the [combined journey](../fixtures/dispatch/tests/browser/integrations.spec.ts), build Dispatch and run `pnpm exec playwright test -c .fixtures/dispatch integrations.spec.ts --debug`. Open South 42 in German, enable reports, watch orders, join the room and attach a PNG. A second browser joins as Blair and edits the order. The seeded report stays independent of that edit and attachment. During a stream interruption the local receiver sees a category, release and new reference. Switching workspace retires pending work and connections. Joining or watching again is explicit.

## Verify a second service

[Rooms](../fixtures/rooms/) has its own HTTP contract and needs no running Dispatch service. Run the following from the repository root.

```sh
pnpm verify:fixture rooms
```

For a manual walkthrough, run `pnpm exec playwright test -c .fixtures/rooms --debug -g 'competing member'` after verification. Step through the first navigation to `/rooms/quay/2030-06-11` on the test's origin. Sign in as Ira and reserve Tern at 09:00 UTC. Select Heron at 11:00. In another browser context sign in as Mina and reserve that slot first. Ira's attempted move should keep the existing booking and the rejected selection. Choose Osprey at 14:00, reschedule and reload. The service allows one hour per member, building and date.

To connect a different service, keep these parts with the product.

1. Define the [wire values](../fixtures/rooms/src/product/contract.ts) independently of the browser controls. Decode the actual precision, scope and version returned by the service. Put only shareable inputs in the route. Include the signed-in member in the cache key.
2. Start a [test service](../fixtures/rooms/tests/service/rooms.ts) on `127.0.0.1` port zero per scenario. Handle API requests there and forward static GETs with the browser's Accept header to the Playwright `baseURL`. Navigate to the service origin. Caddy alone returns 404 for API requests. Close the listener and connections in `finally`. Keep synthetic identities, fault switches and records in the test process. Disable tracing for authenticated journeys.
3. Give [one intent](../fixtures/rooms/src/product/bookings.ts) the exact proposal and original revision. The receiver checks the caller, slot and revision and records its decision with the key atomically. Rooms returns a terminal decision, so it needs no receipt polling. A service that accepts work for later processing needs a [separate completion check](service-contracts.md#request-and-track-a-visit).
4. In the [browser tests](../fixtures/rooms/tests/browser/rooms.spec.ts), interrupt the body after commit. Check the unknown state, then choose **Recover request**. Inspect the service for two attempts and one commit. A replay confirms the original decision. Read the current booking separately because another tab can already have moved it. If that read fails, retry the read alone.

Rooms keeps a key in memory for up to five minutes from submission. Leaving the schedule or reloading discards it. Reopen the same day as the same member to check the current booking. The local service retains decisions until the scenario ends. A real service must define retention and enforce atomicity across workers and restarts.

## Move to a standalone product

Start from tracked source. For Rooms, replace `index.html`, `src/main.tsx` and the entire `src/product/` with their counterparts in [fixtures/rooms](../fixtures/rooms/). Delete `tests/browser/proofroom.spec.ts` and merge the product's `tests/` into the root tests. Keep the shared platform and delivery checks. Run `pnpm verify` at the root. This also works while you retain the reference fixtures.

To retire the entire example matrix, check what the new product still uses.

1. Remove `fixtures/`, `scripts/check-fixture.mjs`, the fixture and Dispatch package scripts and their [CI steps](../.github/workflows/ci.yml). Remove the `steps.fixtures.outcome` condition from the trace upload. Keep the root and container failure conditions, `scripts/typecheck.mjs` and `scripts/test-container.sh`. Drop fixture patterns from Biome while keeping the browser rule on `src/**`.
2. Remove unused [integrations](#choose-dispatch-integrations) with their helpers, tests and dependencies. Only Proofroom and Minimal call `tests/platform/static-build.ts`. Rooms uses its own build assertions and still needs the shared loopback server. If using Knip, review the browser entry, tests, scripts and configuration files before acting on its suggestions. Keep Caddy in `.tool-versions` even if Knip reports an unlisted binary.
3. Rooms and Minimal can drop `@base-ui/react`, `@fontsource-variable/dm-sans` and `lucide-react` once the gallery is gone. If no styles use Tailwind, remove the plugin from `vite.config.ts`, drop `@tailwindcss/vite` and `tailwindcss` and delete their group in [Renovate](../renovate.json). Keep Zod for the JSON reader tests. Update the lockfile with pnpm. After removing the generator, rerun `pnpm peers check` and retire its mismatch warning in CI and the dependency guides.
4. Replace sample guides and links, including those in `README.md`, `AGENTS.md` and the delivery guide. Run `actionlint` and `lychee --offline --include-fragments README.md AGENTS.md docs`. From a clean `pnpm install --frozen-lockfile`, run `TYPECHECK_FULL=1 pnpm verify`, then `pnpm test:container` against the same build.

## What to learn from the sample

The collection loads from a bundled JSON asset. Status and layout survive reload through the URL. Title search stays local. A decision and note are written to this browser before the visible collection is updated. The export contains the whole collection regardless of filters.

This is single-browser sample data. Tabs can have different snapshots and later writes to a print can overwrite earlier decisions. Use disposable content. Site-data removal deletes edits. For shared work, introduce a service with identity, authorization and conflict handling. Read [Service contracts](service-contracts.md) first.

## Review the first feature

Try a narrow viewport and keyboard only. Open a saved URL from a fresh session. Fail the read, recover and submit a change. Check the actual result again after reload. For a service-backed product, repeat with another account and a lost response. Keep any unsupported recovery path explicit in the handoff.
