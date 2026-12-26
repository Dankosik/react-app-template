# Contributing

## Work independently

Keep main read-only during development. For a repository with an upstream, fetch main before creating a task branch and check drift again before final validation. Give concurrent writers separate worktrees. Stage only owned changes. Keep publishing and merging separate from implementation.

Use the tool versions in `.tool-versions` and the package manager pinned in the manifest. With mise, install the tools and make them available on PATH. The verification job uses the following sequence from the repository root.

```sh
actionlint
lychee --offline --include-fragments README.md AGENTS.md docs
pnpm install --frozen-lockfile
pnpm check
pnpm exec playwright install --with-deps chromium
pnpm test:browser
pnpm test:container
```

On a machine with browser dependencies already installed, `pnpm exec playwright install chromium` is sufficient. Docker is needed for the final command. Browser checks use a loopback port and start their own server. Run the native and container stages sequentially. Both exercise the last build, so rebuild after source changes.

## Choose a check that can fail for the right reason

* `pnpm format` applies formatting and import organization. `pnpm check` checks source, types and Vitest contracts and produces the production bundle.
* Use a real local HTTP boundary for transport behavior. For interaction changes observe the built application, including an error and a successful recovery. Playwright can exercise focus and narrow screens. Automated accessibility checks cover only part of the experience.
* Keep product journeys separate from platform and delivery contracts. When changing a dependency boundary, try an independent copy without the sample. Inspect shipped files and browser requests as well as imports.
* For documentation changes, follow the adopter path and check internal links. Keep enduring decisions here and versions, symbols and exact configuration in the owning manifests and source.

Prefer a failure that a user can actually reach. Prove a regression with a failing observation, change the owner and repeat the observation. Report any omitted stage and the specific behavior that remains unverified.
