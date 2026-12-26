# Contributing

## Work independently

For dependency changes, follow the [installation policy](install-policy.md) for permissions, urgent patches and the generator's known peer mismatch.

Keep main read-only during development. For a repository with an upstream, fetch main before creating a task branch and check drift again before final validation. Give concurrent writers separate worktrees. Stage only owned changes. Keep publishing and merging separate from implementation.

Use the tool versions in `.tool-versions` and the package manager pinned in the manifest. With mise, install the tools and make them available on PATH. The verification job uses the following sequence from the repository root.

```sh
actionlint
lychee --offline --include-fragments README.md AGENTS.md docs
pnpm install --frozen-lockfile
pnpm check
pnpm check:fixtures
pnpm exec playwright install --with-deps chromium
pnpm test:fixtures
pnpm test:browser
pnpm test:container
```

On a machine with browser dependencies already installed, `pnpm exec playwright install chromium` is sufficient. Docker is needed for the final command. Both browser commands exercise the last build, so rebuild after source changes.

Separate worktrees can run browser checks concurrently. Caddy or Docker assigns a fresh loopback port and Playwright passes that address to the browser workers. The [container check](../../scripts/test-container.sh) maps the host port to 8080 and removes its own container and image tag on exit. Keep suites sequential within one worktree because each run replaces its `test-results/`.

## Run a single product

| Product | Check and build | Test in Chromium | Static output |
| --- | --- | --- | --- |
| Proofroom | `pnpm check` | `pnpm test:browser` | `dist/` |
| Minimal | `pnpm check:fixture minimal` | `pnpm exec playwright test -c .fixtures/minimal` | `.fixtures/minimal/dist/` |
| Dispatch | `pnpm check:fixture dispatch` | `pnpm exec playwright test -c .fixtures/dispatch` | `.fixtures/dispatch/dist/` |
| Dispatch with local note only | `pnpm check:fixture dispatch-readonly` | `pnpm exec playwright test -c .fixtures/dispatch-readonly` | `.fixtures/dispatch-readonly/dist/` |
| Dispatch with editor only | `pnpm check:fixture dispatch-edit` | `pnpm exec playwright test -c .fixtures/dispatch-edit` | `.fixtures/dispatch-edit/dist/` |
| Rooms | `pnpm check:fixture rooms` | `pnpm exec playwright test -c .fixtures/rooms` | `.fixtures/rooms/dist/` |
| Dispatch without the six integrations | `pnpm check:fixture dispatch-basic` | `pnpm exec playwright test -c .fixtures/dispatch-basic` | `.fixtures/dispatch-basic/dist/` |

For a single [integration](../building-an-app.md#choose-dispatch-integrations), substitute `locale`, `upload`, `download`, `stream`, `presence` or `diagnostics` for `basic` in both commands. Each adds one integration to the same basic editor, visit and queue product. The [control test](../../fixtures/dispatch-controls/control.spec.ts) checks the build, controls, storage, requests and recovery. Each enabled case also runs its own browser scenarios. The [runner](../../scripts/dispatch-controls.mjs) includes these builds and tests in the plural commands and CI.

To prove the omission check, copy `fixtures/dispatch-controls/download.tsx` over `.fixtures/dispatch-basic/src/product/integrations.tsx`. Run `pnpm exec vite build .fixtures/dispatch-basic` and `pnpm exec playwright test -c .fixtures/dispatch-basic control.spec.ts`. Expect the download module check to fail. Restore the copy with `pnpm check:fixture dispatch-basic`.

Run commands from the repository root. The fixture commands rebuild disposable copies from [tracked inputs](../building-an-app.md) and share the root installation. Edit `fixtures/`, never `.fixtures/`. A failed run can be retried by rebuilding just that copy. The two plural commands run all fixture builds and browser suites respectively. [Dispatch](../service-contracts.md) and [Rooms](../building-an-app.md#verify-a-second-service) each start their own loopback service during tests. The container receives just the default output and the reference Caddy configuration.

The read-only and editor controls replace `actions.tsx`, `queue-views.ts` and `queue-renderers.ts` in the product and supply their own browser journeys. Both keep the ordinary queue. The editor control includes the table, and the full product also includes the virtual list. They share the HTTP service, build settings and test helpers. [Artifact assertions](../../fixtures/dispatch/tests/browser/build.ts) cover the module list and emitted scripts, styles and assets. For a negative control, add a visible `.queue-table` rule to `.fixtures/dispatch-readonly/src/product/theme.css`, run `pnpm exec vite build .fixtures/dispatch-readonly` and rerun its browser checks. Expect the CSS assertion to fail. Rebuild that copy from the table to restore it.

`pnpm check:fixtures` starts with `pnpm check:dispatch` to detect stale wire declarations. Run `pnpm generate:dispatch` after changing the service schema and check the Dispatch build for incompatible consumers. Each Vite build writes a local `.checks/modules.txt` beside `dist/`. The static product tests inspect this list, including lazy chunks, the published files and browser traffic. Keep these directories together for local checks and ship only `dist/`.

## Keep browser diagnostics private

Playwright tracing is off by default. Keep session, draft, upload and receipt tests untagged. Use only disposable inputs and avoid assertions that print private values. The shared [configuration](../../playwright.config.ts) suppresses automatic page snapshots. Local failure reports can still contain test source and error details.

Reserve `@trace-safe` for individual reviewed synthetic tests with no private input, such as the [delivery checks](../../tests/browser/delivery.spec.ts). Playwright matches this marker in tags and titles. Never put it on a suite. Run from the repository root so each invocation replaces the previous results. After a native or container failure, CI retains only `test-results/synthetic/*/trace.zip` for three days.

## Exercise a release change

The full Dispatch fixture builds A and a disposable B under `.fixtures/dispatch/.checks/release-b/`. The plural fixture commands in CI include both the build and the browser exercise. Use the same commands locally or focus on a single journey after building.

```sh
pnpm check:fixture dispatch
pnpm exec playwright test -c .fixtures/dispatch release-visit.spec.ts
```

In the [combined check](../../fixtures/dispatch/tests/browser/release-visit.spec.ts), Alex edits South 42 and requests a visit. After activation a fresh tab opens B while Blair's independent A tab still loads its original queue. Removing A's queue makes Alex's first request fail. The test checks the draft and receipt before deliberate reload, reads the outcome as Alex, verifies denial as Blair and restores A. The service must record exactly one visit and no order edit.

Use the [measurement guide](../performance.md) for before and after runs, the [host example](../releases.md) for preparation and rollback and the [recovery guide](../recovery.md) for offline and failed loads. Keep disposable copies out of `dist/`. The [single-image check](../delivery.md#run-the-reference-server) continues to run against Proofroom.

To check that an unused recovery module would be detected, build the editor-only control and append `void import('./platform/recovery');` to `.fixtures/dispatch-edit/src/main.tsx`. Run `pnpm exec vite build .fixtures/dispatch-edit` and repeat its browser test. The module check should fail even though no recovery UI was added. Restore with `pnpm check:fixture dispatch-edit`.

## Choose a check that can fail for the right reason

* `pnpm format` applies formatting and import organization. `pnpm check` checks source, types and Vitest contracts and produces the production bundle.
* Use a real local HTTP boundary for transport behavior. For interaction changes observe the built application, including an error and a successful recovery. Playwright can exercise focus and narrow screens. Automated accessibility checks cover only part of the experience.
* Keep product journeys separate from platform and delivery contracts. When changing a dependency boundary, try an independent copy without the sample. Inspect shipped files and browser requests as well as imports.
* For documentation changes, follow the adopter path and check internal links. Keep enduring decisions here and versions, symbols and exact configuration in the owning manifests and source.

Prefer a failure that a user can actually reach. Prove a regression with a failing observation, change the owner and repeat the observation. Report any omitted stage and the specific behavior that remains unverified.
