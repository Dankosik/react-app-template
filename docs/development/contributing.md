# Contributing

## Work independently

For dependency changes, follow the [installation policy](install-policy.md) and [review the dependency diff](dependency-review.md) manually. CI reports peer issues. It leaves the generator's known TypeScript mismatch visible and treats exit code 1 from `pnpm peers check` as advisory. Review the full report for new issues.

Keep main read-only during development. For a repository with an upstream, fetch main before creating a task branch and check drift again before final validation. Give concurrent writers separate worktrees. Stage only owned changes. Keep publishing and merging separate from implementation.

Use the tool versions in `.tool-versions` and the package manager pinned in the manifest. With mise, install the tools and make them available on PATH. Select workspace TypeScript and Biome in your editor. Extensions and Git hooks are optional.

## Reproduce CI

The [verification job](../../.github/workflows/ci.yml) runs sequentially on pull requests and pushes to main. It checks declarations on every run, covering changes to the manifest, lockfile, workspace policy, generator and schema without path filters. Run this sequence from the repository root.

```sh
(
  set -e
  export CI=true TYPECHECK_FULL=1
  actionlint
  lychee --offline --include-fragments README.md AGENTS.md docs
  pnpm install --frozen-lockfile
  pnpm peers check || test "$?" -eq 1
  pnpm lint
  pnpm typecheck
  pnpm test
  pnpm build
  pnpm check:fixtures
  pnpm exec playwright install --with-deps chromium
  pnpm test:fixtures
  pnpm test:browser
  pnpm test:container
)
```

On a machine with browser dependencies already installed, `pnpm exec playwright install chromium` is sufficient. Docker is needed for the final command. All three browser commands use the preceding builds. Rebuild after source changes.

Separate worktrees can run browser checks concurrently. Caddy or Docker assigns a fresh loopback port and Playwright passes that address to the browser workers. The [container check](../../scripts/test-container.sh) maps the host port to 8080 and removes its own container and image tag on exit. Keep suites sequential within one worktree because each run replaces its `test-results/`.

## Run a single product

Run from the repository root. `pnpm check:fast` checks all source with Biome, then runs root types and Vitest. `pnpm check` adds a fresh root build. Use the commands below for checks through Chromium.

| Product | Verify from source |
| --- | --- |
| Proofroom | `pnpm verify` |
| Minimal | `pnpm verify:fixture minimal` |
| Rooms | `pnpm verify:fixture rooms` |
| Dispatch with both releases | `pnpm verify:fixture dispatch` |
| Local note only | `pnpm verify:fixture dispatch-readonly` |
| Editor only | `pnpm verify:fixture dispatch-edit` |
| Editor, visit and queue without integrations | `pnpm verify:fixture dispatch-basic` |
| One [integration](../building-an-app.md#choose-dispatch-integrations) | `pnpm verify:fixture dispatch-upload` or replace `upload` with `locale`, `download`, `stream`, `presence` or `diagnostics` |

Fixture verification lints the selected product, overlays and shared inputs. Dispatch variants also run `pnpm check:dispatch`. Edit the [service schema](../../fixtures/dispatch/tests/service/openapi.yaml), then run `pnpm generate:dispatch` and commit the regenerated declarations alongside it. The generator owns `dispatch.d.ts`. After dependency or generation changes, prefix verification with `TYPECHECK_FULL=1` to check declaration files too.

The [copy script](../../scripts/check-fixture.mjs) recreates `.fixtures/<name>/` and runs browser and tooling type checks, Vitest and Vite in that copy using the root installation. Each build has its own `.checks/modules.txt` beside `dist/`. Keep both for local [artifact checks](../../fixtures/dispatch/tests/browser/build.ts) and ship only `dist/`. For CI, `pnpm check:fixtures` checks generation once and builds the registered copies. `pnpm test:fixtures` runs their browser suites in the same order.

### Find the owning source

Edit [tracked inputs](../building-an-app.md), then repeat verification. Changes in `.fixtures/` disappear on rebuild. For a diagnostic in `.fixtures/dispatch-edit/src/product/actions.tsx`, edit `fixtures/dispatch-edit/src/product/actions.tsx`. Follow this order for the other files.

1. Dispatch controls start with `fixtures/dispatch/` minus its browser specs. The service and helpers stay in the copy.
2. An entry from `fixtures/dispatch-controls/` replaces `integrations.tsx`. The English overlay replaces the locale except in `dispatch-locale`, which keeps the bilingual catalog and uses `basic-de.ts`.
3. Read-only and editor overlays replace actions, queue views and renderers and supply their own journeys. Basic and single integrations use the [control test](../../fixtures/dispatch-controls/control.spec.ts). A single integration also runs its dedicated spec.
4. The root platform, checks and configuration are shared. A collision with these inputs fails assembly.

### Debug one stage

* `pnpm build` builds the root. `pnpm serve:fresh` builds it before starting Caddy. `pnpm serve`, `pnpm test:browser` and `pnpm test:container` use the last root build.
* `pnpm check:fixture dispatch-edit` assembles, type-checks, tests and builds that fixture without lint, generation or Chromium. `pnpm exec playwright test -c .fixtures/dispatch-edit edit-only.spec.ts --reporter=line` exercises the last copy.
* `pnpm exec vitest run tests/platform/dependencies.test.ts --reporter=dot` focuses on the root import rules. Report any filters and what remains unverified.

For a negative control, copy `fixtures/dispatch-controls/download.tsx` over `.fixtures/dispatch-basic/src/product/integrations.tsx`. Run `pnpm exec vite build .fixtures/dispatch-basic` and `pnpm exec playwright test -c .fixtures/dispatch-basic control.spec.ts`. Expect the download module check to fail. Restore the copy with `pnpm verify:fixture dispatch-basic`. To test CSS omission, add a visible `.queue-table` rule to `.fixtures/dispatch-readonly/src/product/theme.css`, rebuild that directory with Vite and rerun its browser checks. Expect the CSS assertion to fail. Restore with `pnpm verify:fixture dispatch-readonly`.

## Keep browser diagnostics private

Playwright tracing is off by default. Keep session, draft, upload and receipt tests untagged. Use only disposable inputs and avoid assertions that print private values. The shared [configuration](../../playwright.config.ts) suppresses automatic page snapshots. Local failure reports can still contain test source and error details.

Reserve `@trace-safe` for individual reviewed synthetic tests with no private input, such as the [delivery checks](../../tests/browser/delivery.spec.ts). Playwright matches this marker in tags and titles. Never put it on a suite. Traces exclude source files and test attachments. Run from the repository root so each invocation replaces the previous results. After a fixture, root or container browser failure, CI retains only `test-results/synthetic/*/trace.zip` for three days.

## Check browser validators

The [Vite plugin](../../vite.config.ts) checks the module IDs in every JavaScript chunk, including dynamic imports. If the build reports `includes classic Zod`, follow the named module back to the importing code or dependency. Use [Zod Mini](../building-an-app.md#decode-browser-inputs) in browser code. When upgrading Zod, verify the package layout against this check.

To exercise the failure, run `pnpm check:fixture minimal` and append `void import('zod').then(z => z.string().parse('ok'));` to `.fixtures/minimal/src/main.tsx`. Run `pnpm exec vite build .fixtures/minimal` and expect the deferred chunk to fail the check. Run `pnpm check:fixture minimal` again to restore the disposable copy.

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
