# Localize a product

Dispatch starts in English. Open `/workspaces/north/orders?prefix=42&view=table` and sign in as Alex. Change the prefix without submitting, then choose **Deutsch** in **Language**. The applied URL, typed prefix and selection stay independent. Open order 42 and choose **Auftrag bearbeiten**. Change the priority and switch back to English without leaving the editor.

## Connect a catalog

Use [loadCatalog](../src/platform/catalog.ts) for a flat dictionary of trusted product messages. It creates a separate i18next instance per catalog and returns its translator and locale. Punctuation belongs to the message key. The caller decides which returned translator to display. Use the library's ordinary options for plurals, interpolation and default values.

1. Choose the supported languages, source copy and missing-message policy. Dispatch normally uses English source strings as keys, so a missing or empty [German](../fixtures/dispatch/src/product/de.ts) translation displays its English key. Queue status messages supply a complete [English](../fixtures/dispatch/src/product/english.ts) fallback. Translate both `_one` and `_other` because i18next tries `_other` before the fallback when `_one` is missing. The numeric count selects the plural form. Translators can place the formatted order count `{{total}}`, current page `{{page}}` and page count `{{pages}}` in any order.
2. Connect a [provider](../fixtures/dispatch/src/product/locale.tsx) through the [router](../fixtures/dispatch/src/product/router.tsx) so route errors, sign-in and protected pages share one preference. Dispatch lazy-loads the German catalog and translator together. It displays the loaded language only while selected. A late load can populate its own query without changing the current language.
3. Keep the document language, title, labels, accessible names and validation copy in sync. Translate [recognized problems](../fixtures/dispatch/src/product/edit-order.ts) at render time using the optional message callback in [useFormProblems](../src/platform/form-problems.tsx). Never use raw service text as a translation key. Order titles, locations, identifiers and entered values remain as supplied.
4. Choose formatting rules independently of API values. The [editor](../fixtures/dispatch/src/product/editor.tsx) stores an illustrative EUR fee as 123456 integer cents. Only formatting divides by 100. The instant `2030-01-31T23:30:00Z` displays on February 1 in `Europe/Berlin`. Neither example enters the edit request. Contact windows still carry local `HH:mm` strings, and priority still carries `normal` or `urgent`. Native time controls and browser dialogs can follow the browser's own language settings.

## Restore and recover

Only `de` in the tab's `sessionStorage` key `dispatch.locale` restores German. English removes the key. An unknown value or unavailable storage starts in English. If storage is blocked, the operator can still switch for this page. Locale is independent of route, account and order identity. A service returning different representations by language would need that input in its request and cache key.

On a failed catalog load, Dispatch keeps the current page and drafts usable in English and removes the preference when possible. A browser can remember a failed module import until reload. Finish or save authorized work first. Reloading clears tab drafts. Choose German again after the asset is available.

## Check both paths

Run the [browser journeys](../fixtures/dispatch/tests/browser/locale.spec.ts) against the production build.

```sh
pnpm check:fixture dispatch
pnpm exec playwright test -c .fixtures/dispatch locale.spec.ts
```

For English only, replace the provider module with the [English-only source](../fixtures/dispatch-english/src/product/locale.tsx). It keeps the product's source copy and removes the router wrapper, catalog query, selector, stylesheet and storage access. For a permanent removal, delete the unused German catalog, language CSS and localized journeys. Remove the platform helper, its test and i18next once no consumer remains.

Compare the emitted modules in `.checks/modules.txt`, every file in `dist/` and the browser traffic in both products. The English-only build has no i18next, catalog helper, German chunk or language selector styles. Opening a protected order should still work without reading or writing a language preference.
