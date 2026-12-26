# Architecture

## Browser application, independent services

React handles rendering and Vite produces portable static assets. TanStack Router owns navigation. TanStack Query owns the lifecycle of remote snapshots. The product controls which capabilities are connected at startup.

```text
Product routes, actions, views and design
     │                             │
     ▼                             │
Application assembly               │
     │                             │
     ▼                             ▼
Independent technical capabilities
     │
     ▼
Browser standards and maintained libraries
```

The document and application entry belong to the adopter. Import shared behavior explicitly. Keep product data, configuration and visuals out of the platform dependency graph. A product can also use any library directly.

### Checking imports

Browser code cannot import `tests/` or Node built-ins, even for types. Local imports from `src/platform/` must stay there. Capabilities cannot import `src/platform/assembly/`. Both layers can use installed browser packages. When the [import test](../../tests/platform/dependencies.test.ts) reports `source -> target`, move product wiring to `src/main.tsx` or `src/product/` and pass the needed value into the capability. Keep test helpers and Node code outside the browser project.

Vitest runs this check in the root and each assembled fixture, after overlays have replaced their base files. The [browser project](../../tsconfig.browser.json) must select platform files. The test uses TypeScript module resolution on JavaScript and TypeScript sources, including unused files, type imports, re-exports and literal `import()` calls. It checks relative paths and Vite root paths, including direct imports of styles and assets. It cannot follow computed imports, globs, CSS references or URLs constructed at runtime. Check emitted files and browser requests when replacing a product or removing a capability.

### Independent capabilities

A capability owns one technical guarantee that would otherwise be easy to lose. For example, the JSON read path applies cancellation and a caller-supplied deadline through body consumption, checks HTTP status and returns the product decoder's output. The product chooses the URL, accepted shape and recovery policy. The [service example](../service-contracts.md) connects a generated client to a bounded JSON operation. The session transport and tab events work independently of that client. The product owns the protected query keys, freshness, recovery and draft retention.

### Assembly

Assembly connects the query client, router and React lifetime. Each mounted application gets its own client. The product supplies a route tree and can preload data through the same client that screens observe. A route loader starts the read, while the cache owns its result and freshness. A product with a different lifecycle can compose those pieces directly.

### Product

The product owns screens, layout, assets, design tokens, forms, route semantics and business outcomes. Use native controls for ordinary interactions and Base UI for behavior such as modal focus containment. Tailwind is a styling tool. Products choose the visual language. A complex form or table may justify a dedicated headless library without making it part of every screen.

## State ownership

| Question | Authority | Failure to prevent |
| --- | --- | --- |
| What should a shared link or Back restore? | Validated route and search parameters | Losing filters or trusting malformed input |
| What was last confirmed for this user and resource? | Service and scoped query cache | Displaying another workspace's data |
| What has the user changed since opening this form? | Current editing session | A refresh overwriting typing |
| Who may see or change this record? | Server | Treating a hidden button as enforcement |
| Did the write take effect? | Operation owner and its receipt | Duplicate effects after a lost response |
| Which dialog may a response close? | The still-current attempt and editor | A delayed response dismissing a new draft |

Keep transient controls local. Add a client store only when a shared client-side model such as an editor history has a lifetime larger than one component tree. Give each value a single owner and derive the rest.

## Trade-offs

Client rendering keeps hosting simple and makes startup depend on script and data delivery. Start independent requests together and avoid fetching only after a deep component mounts. Split code at real journey boundaries and compare the emitted files and browser requests. Keep a way to recover when old tabs request retired assets.

A single application and package is sufficient for the reference product. Extract a shared package only when independently built consumers need it. Keep cross-product integration on [ordinary HTTP contracts](../service-contracts.md).

## Technology decisions

| Choice | Reason | Revisit when |
| --- | --- | --- |
| React, strict TypeScript and Vite | Standard browser output, typed component boundaries and a development server with no production Node dependency | Essential content must arrive before JavaScript, or measured startup costs justify another rendering strategy |
| TanStack Router and Query | A typed route can start loading before its screen renders, while one cache handles subscriptions and freshness | A feature needs a different data model such as a persistent offline replica |
| [Zod Mini](../building-an-app.md#decode-browser-inputs) at browser boundaries | Decode untrusted inputs while letting the bundler drop unused validators | The service contract supplies an equivalent maintained runtime decoder |
| Tailwind and Base UI | Product-owned styles with tested interaction primitives for complex controls | A native control covers the whole interaction or a product already owns an accessible equivalent |
| Biome, Vitest and Playwright with axe | Check source, exercise real I/O and verify built journeys with a browser | A failure requires another environment, device, assistive technology or live service |
| Caddy and an optional container | Reproduce routing, response headers and cache behavior locally | The deployment platform can serve the same artifact and preserve those guarantees |

Keep the manifest limited to active consumers. The [roadmap](../roadmap.md) links each milestone to a reference journey and identifies what an adopter still owns.
