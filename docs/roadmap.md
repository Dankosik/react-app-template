# Roadmap

## Available foundation

The repository starts a static React application with typed navigation, a shared query client per mount, bounded JSON reads, runtime decoding and local delivery. Proofroom exercises filtering, switching layouts, reviewing a print, recovering from a storage failure and exporting decisions. The sample owns its assets and visual language.

The sample's local persistence is a product choice. [Minimal and Dispatch](development/contributing.md#run-a-single-product) exercise replacement builds and shared checks. Minimal has no backend. Dispatch exercises public reads against a disposable loopback service with an example OpenAPI description. The template does not yet include a generated client, remote mutations, identity, a multi-tenant cache policy or real-time connections.

## Planned work

Each milestone below calls for working code, an adopter and a failure check. Selecting a capability in a particular product is optional. Its absence from Proofroom does not close the milestone. If an adopter needs a dedicated fixture, build it outside the default product and verify both connected and omitted cases.

| Milestone | What to deliver | Evidence that matters |
| --- | --- | --- |
| Service-backed workflows | OpenAPI client generation, HTTP problem handling, session integration and scoped reads | A signed-in user can recover from expiry without another account seeing the previous user's results |
| Safe changes | Forms, validation, operation receipts, conflict handling and uncertain outcomes | A lost confirmation can be reconciled without a duplicate effect and a failed refresh cannot undo a confirmed save |
| Data-heavy screens | URL-driven pagination, accessible tables, complex fields and virtualized collections | Shared links restore the view and keyboard users can reach off-screen actions |
| Independent adoption | A second application with different design, workflow and endpoint ownership | Replace all sample modules while reusing the same foundation and checks |
| Additional capabilities | Localization, uploads and downloads, event streams and redacted diagnostics | Each capability works in its own scenario, handles interruption and disappears from an unconnected build |
| Release recovery | Asset retention, old-tab recovery and performance evidence for real journeys | A version change preserves work and remains reversible |

Use TanStack Form, Table and Virtual as the first candidates for the corresponding complex interactions. Use Testing Library for isolated component contracts and MSW for network scenarios where they add coverage beyond the browser suite. Evaluate a separate client store when a product owns long-lived shared editing state.

The platform stays independent of Nilshift, Astro, a specific identity provider and any hosting vendor. See [architecture](architecture/README.md) for the selection rules.
