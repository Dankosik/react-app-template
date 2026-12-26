# Download a protected report

Open North or South work order 42 as Alex. Press **Download report**. The [service](../fixtures/dispatch/tests/service/report.ts) supplies one fixed report per workspace, independent of attachments and subsequent edits. Blair can request only the South report. No request starts on opening an order.

## Adopt the small-file path

Use [download](../src/platform/download.ts) for same-origin, cookie-authenticated GETs. Supply the route, headers, deadline, maximum size, expected media type, byte check and safe filename policy. The operation rejects redirects and bypasses the HTTP cache. It requires HTTP 200, the selected media type, no content encoding and a positive Content-Length within the limit. It buffers the entire file in memory and checks the byte count again before handoff. Keep compression off for this endpoint. For large files or unknown lengths, choose a separate streaming or browser-managed delivery contract.

The [Dispatch control](../fixtures/dispatch/src/product/download.tsx) requests `/api/workspaces/{workspace}/orders/42/report` with the current principal as a precondition. The [gateway](../fixtures/dispatch/tests/service/dispatch.ts) verifies the cookie, principal and access to that order. There is no credential in the URL. The budget is ten seconds including body consumption. Reports are at most 64 KiB of UTF-8 plain text. The first line must identify the requested workspace and order, followed by nonempty content and a final newline.

Dispatch accepts a single UTF-8 `filename*` parameter on an attachment. The decoded name must start with `Bericht-`, contain only letters, numbers and hyphens in the remaining stem and end in `.txt`. Missing, unsafe or unrecognized suggestions use `report-42.txt`. A new product owns its allowed formats and naming rules.

## Recover or stop

**Cancel download** aborts the pending request. Leaving the scoped order or losing access also cancels it. A late body cannot trigger a new download. A 401 returns to sign-in and a 403 to access recovery. If access expires after headers, the fixture interrupts the held body. Use the same button to retry a failed or incomplete read. The service checks authorization again.

After validation the app clicks a temporary download link and releases its blob URL after one second. **Report offered to your browser** means the handoff was requested. From then on the browser controls prompts, cancellation, naming and disk writes. The application cannot confirm a saved file or recall bytes already delivered.

## Verify or remove

Run `pnpm check:fixture dispatch`, then `pnpm exec playwright test -c .fixtures/dispatch download.spec.ts`. The [browser checks](../fixtures/dispatch/tests/browser/download.spec.ts) read the actual download, compare bytes, exercise fallback names, fail responses and release a delayed North body after switching to South.

To omit downloads, remove the control and import from the [Dispatch composition](../fixtures/dispatch/src/product/integrations.tsx), its module, the download helper if unused and the browser spec. Retire the corresponding service route, test controls and permissions if no other consumer needs them. Confirm order detail still loads, both download modules are absent from the build and no report request occurs.
