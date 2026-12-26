# React app template

**Your first commit should be a user-facing feature.**

A source-owned foundation for interactive web applications. Start a customer portal, an operator console or a creative tool with a working browser application, typed navigation, query caching and static delivery. Every copy can evolve and ship independently.

## Try it locally

Use the tools in `.tool-versions` and the package manager pinned in the manifest. With mise available, run `mise install` and put those tools on your PATH.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL Vite prints. The sample, **Proofroom**, lets a reviewer filter prints, switch layouts, make decisions and export a JSON record. Try selecting Pending, approving a print and reloading. The filtered collection should still reflect your decision. There is no account, remote submission or setup secret. Use sample data only. Reviews live in this browser profile on this origin. Export before clearing site data.

Run `pnpm serve:fresh` to build and serve the current source on loopback port 8080. Use `pnpm serve` to inspect the last build.

Install Chromium once with `pnpm exec playwright install chromium`. Run `pnpm verify` for the root or `pnpm verify:fixture minimal` for a replacement. Each command checks the source, builds the selected product and runs its browser tests. For a quick pass without building, `pnpm check:fast` checks source across the repository and runs root types and Vitest.

Three [replacement products](docs/development/contributing.md#run-a-single-product) exercise the same foundation. Minimal counts keyboard actions at `/session`. [Dispatch](docs/service-contracts.md) opens a protected work order, resolves concurrent edits and follows a site visit from acceptance to scheduling. Its [optional integrations](docs/building-an-app.md#choose-dispatch-integrations) add German copy, uploads, downloads, live updates, room presence and error reports. [Rooms](docs/building-an-app.md#verify-a-second-service) books and reschedules a room, including recovery after a lost reply. Each lives under `fixtures/` with its own document, source and browser journeys. The two services run only during local or CI checks.

The [two-release walkthrough](docs/releases.md) uses local Dispatch builds to exercise a cutover, a missing queue module and a rollback. Compare [what loads on each journey](docs/performance.md) and [how a user can protect an open edit](docs/recovery.md) before choosing a delivery policy.

## Make it yours

| Goal | Start here |
| --- | --- |
| Ship the first product feature | [Building an app](docs/building-an-app.md) |
| Understand what belongs in the template | [Vision](docs/vision.md) and [architecture](docs/architecture/README.md) |
| Connect a backend | [Service contracts](docs/service-contracts.md) |
| Release and roll back | [Delivery](docs/delivery.md) |
| Extend or verify the foundation | [Contributing](docs/development/contributing.md) and [agent instructions](AGENTS.md) |
| Review verified examples and remaining product decisions | [Roadmap](docs/roadmap.md) |

Use Astro for public content when the document is the primary experience. This application runs in the browser and can sit beside a marketing site. It can use Nilshift or another HTTP service. Neither is required to build, test or serve the sample.

Released under the [MIT license](LICENSE).
