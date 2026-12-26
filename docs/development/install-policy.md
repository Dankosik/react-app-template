# Dependency installation

Use Node from [`.tool-versions`](../../.tool-versions) and pnpm from [`packageManager`](../../package.json). Run `pnpm install --frozen-lockfile` from the root. [pnpm-workspace.yaml](../../pnpm-workspace.yaml) configures the single root package. The examples share its installation.

## Review an update

Review [Renovate proposals](dependency-updates.md) and manual patches under the same policy.

Use `pnpm update <name>@<version>` for a direct dependency or `pnpm update <name>` for a transitive dependency within its declared range. Review the manifest, both documents in [pnpm-lock.yaml](../../pnpm-lock.yaml) (package manager and application) and any policy diff. Check resolved versions and integrity changes. Restore the prior files together to roll back.

Run `pnpm permissions list` and inspect new requests before approving anything. Unreviewed dependency builds fail installation. Package skills stay unlinked without approval. The template needs neither capability and explicitly declines the skills shipped by React Router. If a product needs one, review the script or skill content and its effects. Explain why in the change and require human review of the exact package version and capability under `permissions`. Select individual skills by name. Never grant permissions to clear a prompt.

## Handle an urgent patch

The policy enforces pnpm's usual one-day release age even when no older version matches. There is no additional provenance gate. Check the actual version selected for ranges. If a fix cannot wait, document the reason, publication time and removal date. Have a maintainer review a temporary entry in `pnpm-workspace.yaml` alongside the patch.

```yaml
minimumReleaseAgeExclude:
  - example-package@1.2.3
```

Use only the exact affected version. Keep the age check for every other release. Repeat the update and verify a clean frozen install. Once the release is a day old, remove the entry and any empty key. Repeat the frozen install without changing the lockfile. Removing the exception early can break even a frozen install.

## Check compatibility

Run `pnpm peers check` separately. It currently exits 1 because `openapi-typescript@7.13.0` wants `typescript@^5.x` and the lockfile resolves `6.0.3`. Investigate any additional issues. Keep TypeScript 6 and the original peer range visible until the generator supports it.

Run `pnpm check:dispatch` and the [affected checks](contributing.md). A generation failure blocks the change. A pass establishes that the declarations match the schema, leaving upstream compiler support unconfirmed.
