# Reviewing dependency changes

Review changes to the manifest, workspace policy or lockfile alongside the [installation policy](install-policy.md). The generator's existing TypeScript peer mismatch is tracked there. Keep generation drift blocking. Secret scanning and push protection are separate GitHub settings. Check them again when adopting the template.

## Compare a pull request

Use OSV-Scanner inventories for manual review. There is no hosted dependency check or agreed blocking threshold. Compare the pull request's merge base and head using the same scanner version, settings and approved offline data snapshot. If either report is missing or incomplete, record the gap and review the raw diff of both lockfile documents.

1. Use the complete `pnpm-lock.yaml` at each revision. The offline inventory options are `--offline --all-packages --format json --lockfile pnpm-lock.yaml`. Preserve the exit status. With OSV-Scanner 2.8.1, both 0 (no matches) and 1 (matches) still need coverage checks. Treat errors as inconclusive even when JSON was written.
2. Compare each inventory against the resolved `packages` keys from **both** YAML documents. Verify the package manager and representative application, build and generator versions. Check changes to integrity, peer resolution and permissions directly in the diff.
3. Compare the sorted package lists from the two validated reports. For example, with `base.json` and `head.json` in a disposable directory, run the following in Bash.

```bash
set -eo pipefail
export LC_ALL=C
for side in base head; do
  jq -r '.results[].packages[].package | .name + "@" + .version' "$side.json" |
    sort -u > "$side.packages"
  test -s "$side.packages"
done
comm -13 base.packages head.packages  # added versions
comm -23 base.packages head.packages  # removed versions
```

Compare reported IDs by package across revisions. Record newly affected packages separately from existing matches and inspect version changes for continuing matches. Identical exit statuses alone cannot establish that nothing changed.

## Evidence and limits

* GitHub Dependency Review returned HTTP 403 for changed and unchanged lockfiles with the available access. The repository SBOM request returned 404. Hosted coverage and workflow token access remain unverified.
* With **synthetic data only**, offline OSV-Scanner 2.8.1 read all 192 resolved package versions from the lockfile at `4ef038d`, including pnpm 12.30.1, React 19.3.1, Vite 8.4.6 and openapi-typescript 7.13.0. Comparing `f564c5f` to `a99a897` added only `@types/ws@8.18.2`, `i18next@27.2.17` and `ws@8.23.4`. Both reports exited 1. A React test marker persisted and only the i18next marker was new. From `a99a897` to `bfb3f17` both lists and markers stayed identical.
* A no-match control exited 0. Missing and malformed lockfiles each exited 127. A missing offline database also exited 127 despite producing an inventory. These controls establish local extraction and comparison only.

Before enabling enforcement on pull requests, repeat the controls in the read-only verification job, confirm an approved data source and agree how to handle new findings. Keep a single review mechanism.
