# Building an app

## Start with one action

Write down who opens which link, what they can change, who confirms success and how they recover if the response never arrives. Choose a first journey small enough to verify from a clean browser. A booking editor might open a filtered calendar, reschedule one slot and show a conflicting update without discarding the user's proposal.

## Replace Proofroom in an independent copy

1. Copy the tracked tree into a new repository. Keep the license and choose your own package identity, application origin and release owner. Run the [local checks](development/contributing.md) once while the sample is intact.
2. Replace `src/product/` as a unit. Keep the document and bootstrap small. Point them to your router, theme and assets and update the browser title, icon, language and no-script message. The platform never discovers a product by scanning directories.
3. Define the first route with TanStack Router. Pass the application query client into the routing context. Decide which values belong in links. Validate those inputs and exercise direct entry, Back and reload.
4. Define query options next to the feature that knows the data. A loader can start a read before rendering. Use the same options in the screen. Include every visibility boundary and data dependency in the key. Set freshness for this resource. The immutable sample catalog is an unusual case.
5. Give the primary action a real result. Confirm success only after the chosen authority acknowledges it. Keep loading, failed load, empty result and failed refresh distinguishable. Make keyboard focus land somewhere useful when a successful change removes a row.
6. Replace sample browser scenarios with product journeys. Keep generic platform and static delivery checks. Remove unused dependencies, downloadable data, artwork, font imports and browser storage keys. Inspect the built directory and network requests for leftovers.

## What to learn from the sample

The collection loads from a bundled JSON asset. Status and layout survive reload through the URL. Title search stays local. A decision and note are written to this browser before the visible collection is updated. The export contains the whole collection regardless of filters.

This is single-browser sample data. Tabs can have different snapshots and later writes to a print can overwrite earlier decisions. Use disposable content. Site-data removal deletes edits. For shared work, introduce a service with identity, authorization and conflict handling. Read [Service contracts](service-contracts.md) first.

## Review the first feature

Try a narrow viewport and keyboard only. Open a saved URL from a fresh session. Fail the read, recover and submit a change. Check the actual result again after reload. For a service-backed product, repeat with another account and a lost response. Keep any unsupported recovery path explicit in the handoff.
