# Roadmap

## Available foundation

The repository starts a static React application with typed navigation, a shared query client per mount, bounded JSON reads, runtime decoding and local delivery. Proofroom exercises filtering, switching layouts, reviewing a print, recovering from a storage failure and exporting decisions. The sample owns its assets and visual language.

The sample's local persistence is a product choice. [Minimal and Dispatch](development/contributing.md#run-a-single-product) exercise replacement builds and shared checks. Minimal has no backend. Dispatch demonstrates [typed HTTP, cookie sessions and scoped recovery](service-contracts.md) with synthetic accounts on loopback. Its optional [order editor and visit requests](service-contracts.md#edit-an-order) exercise conditional saves, validation, lost replies and bounded receipt tracking. The service keeps records for one test scenario. Production identity and durable storage remain product decisions.

Dispatch also demonstrates [a shared, server-paged queue](service-contracts.md#open-a-shared-queue). Its ordinary list, optional semantic table and virtualized list share the route and scoped reads. The browser checks cover keyboard navigation, selection, failed pages and return after an edit.

Dispatch connects [six optional integrations](building-an-app.md#choose-dispatch-integrations). Local browser journeys exercise language changes, scoped uploads and downloads, SSE, room presence and opt-in reports. The same product builds with each feature alone and with all six removed.

[Rooms](building-an-app.md#verify-a-second-service) replaces the gallery with a keyboard-accessible booking table and an independent HTTP contract. It uses the same platform and delivery checks. The service adjudicates competing reservations and replays the original decision after a lost reply.

## Planned work

Each milestone below calls for working code, an adopter and a failure check. Selecting a capability in a particular product is optional. Its absence from Proofroom does not close the milestone. If an adopter needs a dedicated fixture, build it outside the default product and verify both connected and omitted cases.

| Milestone | What to deliver | Evidence that matters |
| --- | --- | --- |
| Release recovery | Asset retention, old-tab recovery and performance evidence for real journeys | A version change preserves work and remains reversible |

Consider TanStack Table if an adopter needs more complex column or row behavior. Use Testing Library for isolated component contracts and MSW for network scenarios where they add coverage beyond the browser suite. Evaluate a separate client store when a product owns long-lived shared editing state.

The platform stays independent of Nilshift, Astro, a specific identity provider and any hosting vendor. See [architecture](architecture/README.md) for the selection rules.
