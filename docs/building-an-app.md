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

## Try the replacement before adopting it

[Minimal](../fixtures/minimal/) supplies its own `index.html`, `src/main.tsx`, `src/product/` and `tests/`. Its browser tests inspect the emitted files and exercise `/session`. Press Tab, then Enter or Space to increment the counter. Reloading resets it. There is no backend or saved review state.

After installing the [local tools and dependencies](development/contributing.md), run these commands from the repository root.

```sh
pnpm check:fixture minimal
pnpm exec playwright test -c .fixtures/minimal
```

The [copy script](../scripts/check-fixture.mjs) recreates `.fixtures/minimal/` with the platform, shared checks and configuration. It runs TypeScript, Vitest and Vite using the root installation. Playwright serves that copy's `dist/` through Caddy. Root `dist/` stays intact. For a failure check, move `.fixtures/minimal/src/main.tsx` aside and run `pnpm exec vite build .fixtures/minimal`. Expect a missing entry error. Repeat the two commands above to restore the copy.

To try another product, copy `fixtures/minimal/` to `fixtures/<name>/`, replace its four inputs and run the same commands with the new name. Add the commands to `check:fixtures` and `test:fixtures` in `package.json` for CI. Remove those entries and the corresponding source and generated directories to retire it.

For a service-backed product, follow the [Dispatch adoption path](service-contracts.md#exercise-a-protected-read). Its [action imports](../fixtures/dispatch/src/product/actions.tsx) show where the product chooses its editing and visit capabilities. Compare the [editor alone](../fixtures/dispatch-edit/src/product/actions.tsx) and [ordinary reads with a local note](../fixtures/dispatch-readonly/src/product/actions.tsx). Each version uses the same order reader and sign-in flow. The [fixture checks](development/contributing.md#run-a-single-product) build and run all three.

To omit a capability, remove its import, state and JSX together. Delete the unused feature source, including its CSS, tests and platform helpers. Remove `@tanstack/react-form` once the last complex editor is gone. Simple forms can keep native controls and React state, as in the [Proofroom editor](../src/product/editor.tsx). If retiring Dispatch, remove its controls, generation and drift scripts, fixture checks, the control copy logic in `scripts/check-fixture.mjs` and the generated file exclusion in `biome.json`. Drop `openapi-typescript` and `openapi-fetch` when no remaining product uses them. Proofroom and Minimal import none of this wiring.

For [server-paged navigation](service-contracts.md#open-a-shared-queue), copy the route, scoped query and ordinary list pattern. Choose the fields that can safely travel in a link. The [read-only control](../fixtures/dispatch-readonly/src/product/queue-views.ts) uses just the ordinary list. The [editor control](../fixtures/dispatch-edit/src/product/queue-views.ts) adds the table. Remove either renderer by deleting its import and entry in [the full product](../fixtures/dispatch/src/product/queue-views.ts), its TSX, CSS and dedicated tests. Drop `@tanstack/react-virtual` when the last virtual view is gone. Update the build assertions to match and verify the ordinary route directly.

For a standalone product, put the chosen inputs at the repository root. Remove any unused fixtures, their scripts and their CI steps. A counter like Minimal can drop `@base-ui/react`, `@fontsource-variable/dm-sans` and `lucide-react` once the gallery is gone. If no styles use Tailwind, remove its Vite plugin from `vite.config.ts` and drop `@tailwindcss/vite` and `tailwindcss`. Keep Zod for the JSON reader tests. Update the lockfile with pnpm and rerun the checks.

## What to learn from the sample

The collection loads from a bundled JSON asset. Status and layout survive reload through the URL. Title search stays local. A decision and note are written to this browser before the visible collection is updated. The export contains the whole collection regardless of filters.

This is single-browser sample data. Tabs can have different snapshots and later writes to a print can overwrite earlier decisions. Use disposable content. Site-data removal deletes edits. For shared work, introduce a service with identity, authorization and conflict handling. Read [Service contracts](service-contracts.md) first.

## Review the first feature

Try a narrow viewport and keyboard only. Open a saved URL from a fresh session. Fail the read, recover and submit a change. Check the actual result again after reload. For a service-backed product, repeat with another account and a lost response. Keep any unsupported recovery path explicit in the handoff.
