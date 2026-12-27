# React app template

This repository gives a developer or coding agent a working starting point for an interactive product. A product owns its copy. Keep repository materials in English and report outcomes in the user's language.

**Think like a maintainer.** You are responsible for the code you write and the decisions you make. Exercise independent engineering judgment. Make choices as if you will be the one maintaining, debugging, and evolving this project for years to come.

## Choose a path

* **Building a product** — read [Building an app](docs/building-an-app.md). Establish the user's action, the authority for its result and the recovery path. Replace Proofroom, including the sample's styling, data and tests. The product brief owns the design.
* **Changing the platform** — read the [vision](docs/vision.md), [architecture](docs/architecture/README.md) and [roadmap](docs/roadmap.md). Trace the real caller before changing a shared contract. A planned capability still needs implementation and evidence. When assigned one, build and test both an adopter and a product that omits it.
* **Integrating an API** — read [Service contracts](docs/service-contracts.md). Inspect the service's actual contract, authentication model and failure behavior before choosing a retry or persistence policy.
* **Shipping or changing checks** — follow [Delivery](docs/delivery.md) and [Contributing](docs/development/contributing.md). Publishing, deploying and sending real transactions need explicit authorization.

## Design rules

1. Keep product code in `src/product/`. Keep independent technical capabilities in `src/platform/` and their composition in `src/platform/assembly/`. Imports point from product to assembly or capabilities, and from assembly to capabilities. Shared code never reads product modules, tokens, routes or environment by convention.
2. Start with browser standards, React and the installed libraries. Keep ordinary JSX, native controls, Fetch, typed router options and query options usable directly. Avoid custom routers, stores, component dialects, form engines and wrappers that only rename a library.
3. Own each value once. Put shareable navigation in validated URLs, remote snapshots in the query cache, drafts in the editing session and transient state near its control. Parse external values before trusting them. For browser schemas use `import * as z from 'zod/mini'`. Keep classic Zod in tests and server code. Respect the current account and workspace on reads and completions.
4. Distinguish a confirmed write, rejection and unknown outcome. Never convert a timeout into permission to repeat a purchase. Preserve eligible edits on failure. Keep credentials, private payloads and raw diagnostics out of URLs, logs, static files and browser storage.
5. The product owns brand, layouts, navigation, permissions and business decisions. Keep optional capabilities independently usable. When omitted they should add no shipped code, requests, credentials or runtime services.
6. Verify the observable result. Cover keyboard and mobile behavior for interactions, failed requests for remote work and direct links for navigation. Keep sample assertions separate from reusable checks.

Work on a task branch and use separate worktrees for concurrent writers. Preserve unrelated work. Keep main read-only during development.

Edit tracked product, overlay and shared inputs. Rebuild disposable copies with `pnpm verify:fixture <name>` or run `pnpm verify` for the root. `pnpm check:fast` skips builds and browsers. Browser-only commands exercise the last build. Follow [Contributing](docs/development/contributing.md#run-a-single-product) for focused checks. Report what the next product reuses, what it must still implement and which checks ran. Name any skipped or filtered checks and the behavior left unverified.
