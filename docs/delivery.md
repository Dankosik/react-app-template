# Delivery

Build once with `pnpm build`. The output is a static application for the origin root. Publish only `dist/`. Every byte, including client configuration and source maps if enabled, is public. The reference server requires no Node process, database or credentials at runtime.

## Route ownership

| Request | Owner |
| --- | --- |
| Public site, for example `example.com` | Independent marketing site such as Astro |
| `app.example.com/api/*` and `/auth/*` | Service or gateway, reserved with a missing-route response until connected |
| `app.example.com/assets/*` | Versioned static resources with real misses |
| Other application document navigations | Application HTML followed by client routing |

A direct visit or refresh must return the shell for application routes. Missing bundles and non-document fetches must retain a real failure. An unknown screen can render a product-owned recovery link after the shell loads. A path prefix on a shared domain requires coordinated changes to the asset base, router base and server matching. The root deployment is the supported starting point.

## Run the reference server

After building, `pnpm serve` uses Caddy on loopback. The reference container copies the same build and configuration into an unprivileged static server. For a local container preview use a loopback port.

```sh
docker build -f deploy/Dockerfile -t app-preview .
docker run --rm -p 127.0.0.1:8080:8080 app-preview
```

Terminate HTTPS at the public edge. Preserve the request origin expected by the service. The included headers request no indexing, restrict scripts and connections to the application origin and allow inline styling for UI behavior. Review them against each product's assets and integrations. Indexing directives do not provide access control.

## Publish and recover

Serve fingerprinted assets immutably and revalidate the HTML. Upload the new assets before switching the document. Retain the previous assets while active tabs may still need them. A single image replacement alone does not provide that retention.

Run the [two-release example](releases.md) to rehearse preparation, activation, retirement and rollback on loopback. Keep the complete release artifacts outside the serving directory. If you already retired a referenced file, restore it from that release **before** rolling back its HTML. Keep the service compatible in both directions, including sessions, outstanding receipts and writes that can complete during the switch.

The [stale-tab recovery example](recovery.md) leaves the editor mounted while checking whether the requested code is available. The [combined browser journey](../fixtures/dispatch/tests/browser/release-visit.spec.ts) uses separate browser caches so one old tab can fetch its retained file while a second later experiences a real miss. It also checks that changing releases never repeats a visit request.

Check a cold visit, a nested link, a missing asset, a reserved route and a previously open tab. Keep the prior document and its assets together for rollback. Coordinate API changes so both active client versions work during the transition. Do not silently reload over a draft. If a browser cannot recover an old chunk, offer a deliberate reload with an explanation of what might be lost.

Keep previews isolated from production accounts, credentials and commercial side effects. CI builds and exercises local artifacts only. Publication and changes to real services require separate authorization.
