# Roadmap

## Available foundation

The repository starts a static React application with typed navigation, a shared query client per mount, bounded JSON reads, runtime decoding and local delivery. Proofroom exercises filtering, switching layouts, reviewing a print, recovering from a storage failure and exporting decisions. The sample owns its assets and visual language.

The sample's local persistence is a product choice. [Minimal and Dispatch](development/contributing.md#run-a-single-product) exercise replacement builds and shared checks. Minimal has no backend. Dispatch demonstrates [typed HTTP, cookie sessions and scoped recovery](service-contracts.md) with synthetic accounts on loopback. Its optional [order editor and visit requests](service-contracts.md#edit-an-order) exercise conditional saves, validation, lost replies and bounded receipt tracking. The service keeps records for one test scenario. Production identity and durable storage remain product decisions.

Dispatch also demonstrates [a shared, server-paged queue](service-contracts.md#open-a-shared-queue). Its ordinary list, optional semantic table and virtualized list share the route and scoped reads. The browser checks cover keyboard navigation, selection, failed pages and return after an edit.

Dispatch connects [six optional integrations](building-an-app.md#choose-dispatch-integrations). Local browser journeys exercise language changes, scoped uploads and downloads, SSE, room presence and opt-in reports. The same product builds with each feature alone and with all six removed.

[Rooms](building-an-app.md#verify-a-second-service) replaces the gallery with a keyboard-accessible booking table and an independent HTTP contract. It uses the same platform and delivery checks. The service adjudicates competing reservations and replays the original decision after a lost reply.

Dispatch defers the queue renderer on a direct order link. The [journey measurements](performance.md), [two-release host](releases.md) and [recovery path](recovery.md) demonstrate the cost and operational consequences of that choice. Proofroom still ships as a single static site.

## Evidence by milestone

Run the [verification workflow](development/contributing.md) from a clean checkout. Each example uses a built application. Service failures and interrupted connections are controlled locally.

| Milestone | Observable check | Product or host decision |
| --- | --- | --- |
| Service-backed workflows | [Expiry and identity changes](../fixtures/dispatch/tests/browser/recovery.spec.ts) withdraw private results and confine a draft to its owner | Supply the production contract, session lifetime and authorization rules |
| Safe changes | [Conditional edits](../fixtures/dispatch/tests/browser/edit.spec.ts) preserve conflicts. [Visit recovery](../fixtures/dispatch/tests/browser/visits.spec.ts) checks attempts and committed effects after a lost reply | Define conflict resolution, atomic acceptance, durable replay and receipt retention |
| Data-heavy screens | [Queue links](../fixtures/dispatch/tests/browser/queue.spec.ts) restore the page. Keyboard checks exercise the [table](../fixtures/dispatch/tests/browser/table.spec.ts) and [virtual list](../fixtures/dispatch/tests/browser/virtual.spec.ts) | Choose shareable filters, page semantics and a keyboard model for the target devices |
| Independent adoption | [Rooms](../fixtures/rooms/tests/browser/rooms.spec.ts) handles competing members, lost confirmation and a later booking change using its own API and interface | Supply the business rules and storage guarantees for the new service |
| Additional capabilities | [Combined Dispatch](../fixtures/dispatch/tests/browser/integrations.spec.ts) and [separate builds](../fixtures/dispatch-controls/control.spec.ts) exercise localization, upload, download, events, presence and diagnostics | Choose features, consent, data limits, transport and recovery policies |
| Release recovery | [A pending visit and an open edit](../fixtures/dispatch/tests/browser/release-visit.spec.ts) span cutover, a retired asset, explicit recovery and rollback | Measure real traffic and decide which work may be lost, how long to retain assets and when API compatibility may end |

These checks cover Chromium, loopback HTTP and local static delivery. Field performance, physical devices, assistive technologies, hosted caches and service durability across workers or restarts need separate evidence.

## When to extend the foundation

Consider TanStack Table if an adopter needs more complex column or row behavior. Use Testing Library for isolated component contracts and MSW for network scenarios where they add coverage beyond the browser suite. Evaluate a separate client store when a product owns long-lived shared editing state.

The platform stays independent of Nilshift, Astro, a specific identity provider and any hosting vendor. See [architecture](architecture/README.md) for the selection rules.
