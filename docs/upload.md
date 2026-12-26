# Attach an order photo

Open North order 42 as Alex in [Dispatch](service-contracts.md#exercise-a-protected-read). Choose **Show attachments**, select a small PNG under **Site photo** and press **Upload photo**. The first read starts when you open the list. The progress bar is indeterminate through transmission and receipt decoding. A completed send alone cannot confirm acceptance.

## Adopt the upload

Mount [useUpload](../src/platform/upload.ts) inside a component whose lifetime matches one authorized resource. [Dispatch](../fixtures/dispatch/src/product/upload.tsx) uses the keyed order visit. Pass a File, same-origin URL, headers, deadline in milliseconds, receipt decoder and settlement callback. Decode the HTTP status and JSON body together. The hook accepts JSON successes and problem JSON errors, rejects redirects and permits one active POST. An interrupted or unrecognized reply yields an undefined result. Send the file as raw bytes so no local path or filename is needed.

The **Cancel upload** button stops the local wait and runs settlement. Leaving the order or losing access aborts the request and retires the callback. Reopen the authorized list to check any effect. The file selection lives only in the native control. Never put it in a query key, persisted draft, diagnostic or trace.

## Decide when another attempt is safe

The [loopback receiver](../fixtures/dispatch/tests/service/attachments.ts) holds bytes only for one scenario. The binary endpoint is `/api/workspaces/{workspace}/orders/{number}/attachments`. The usual Dispatch session and principal checks apply. POST also requires the origin and CSRF checks, an `X-Upload-ID` UUID and an `image/png` body up to 1 MiB. The service checks the PNG signature and requires data after it. It rechecks access before committing. A 413 or 415 invites another selection. A 200 receipt links the upload UUID to the stored attachment ID. Identical bytes share one attachment per order.

GET returns the scoped IDs and byte counts plus a pending flag. Dispatch checks this list after a successful or uncertain POST, including cancellation after acceptance. A match confirms the attachment. During a pending transfer or a failed check, **Check attachments** retries the read alone. A complete authorized list allows another deliberate upload. The service deduplicates identical bytes even if a delayed request crosses that retry. There is no automatic resubmission. Dispatch budgets 30 seconds for sending and receiving the receipt and 10 seconds per list read.

For production, choose your service's format validation, storage, access, retention and duplicate policy. The fixture checks the file header only. It does not decode or publish images, scan files, resume partial transfers or persist effects across restarts.

## Verify or remove

Run `pnpm check:fixture dispatch`, then `pnpm exec playwright test -c .fixtures/dispatch upload.spec.ts`. The [browser checks](../fixtures/dispatch/tests/browser/upload.spec.ts) throttle Chromium, interrupt replies, compare received bytes, switch workspaces and revoke access.

To omit uploads, remove the Upload import and JSX from the [Dispatch composition](../fixtures/dispatch/src/product/integrations.tsx), then delete the product component and unused platform hook. Retire the fixture endpoint and dedicated tests if the service no longer needs them. Confirm order detail still loads without the upload modules, file control or attachment requests. The adopter needs no additional dependency or persistent file permission.
