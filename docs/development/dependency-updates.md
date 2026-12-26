# Review dependency proposals

[Renovate](../../renovate.json) is the sole proposed updater. The repository had no updater configuration and GitHub reported Dependabot security updates disabled. Hosted app access and required reviews remain unverified. Before authorizing a runner, confirm that no other updater is active and require maintainer review on the target branch. Until then, maintainers check upstream releases and submit changes manually.

Renovate cannot approve or merge under this configuration. A human must review every change, including any permission or release-age exception. Follow the [installation policy](install-policy.md) for frozen installs, urgent patches and the known TypeScript peer mismatch. Never grant a build script or package skill to unblock an update. Keep generation drift blocking.

## Check the proposal

* Review React and its types together, and Tailwind CSS with its Vite plugin. Keep major upgrades separate from routine changes. If two majors require each other, test and submit the compatible pair together. Check the Node pin against the manifest's engine range.
* Compare each [action](../../.github/workflows/ci.yml) with the upstream release. Keep a full commit SHA and matching version comment. Check changes to permissions and run `actionlint`.
* Compare the Caddy version in [the host tools](../../.tool-versions) with the [image](../../deploy/Dockerfile). The group may be incomplete while one release is unavailable. Run this from the root and block the change on failure.

```sh
host=$(awk '$1 == "caddy" {print $2}' .tool-versions)
image=$(sed -nE 's/^FROM caddy:([0-9.]+)-alpine@sha256:[0-9a-f]{64}$/\1/p' deploy/Dockerfile)
printf 'Host %s, image %s\n' "$host" "$image"
test -n "$host" && test "$host" = "$image"
```

Verify the digest against the exact upstream Alpine tag, including for a digest-only change. Run the [native and container checks](contributing.md) before merging.

## Inspect discovery locally

With the Renovate CLI available, run these commands from a clean checkout. Use the [local platform](https://docs.renovatebot.com/modules/platform/local/) for a read-only preview.

```sh
renovate-config-validator --strict --no-global renovate.json
LOG_LEVEL=debug renovate --platform=local --dry-run=extract
```

Check the extracted dependencies for the npm packages and locked versions, the pnpm manifest pin, action SHAs, all four tool versions and the image digest. The asdf manager reads actionlint. File-specific rules cover Node, Caddy and lychee. Without GitHub credentials, GitHub tags and releases show `github-token-required`. Compare the action tags and releases of [actionlint](https://github.com/rhysd/actionlint/releases), [Caddy](https://github.com/caddyserver/caddy/releases) and [lychee](https://github.com/lycheeverse/lychee/releases) manually.

For a grouping preview, use a disposable copy with older package versions and replace `extract` with `lookup`. Inspect the proposed branch names. This does not regenerate the lockfile or exercise hosted PRs.

To [disable proposals](https://docs.renovatebot.com/configuration-options/#enabled), set top-level `"enabled": false` in the configuration. Save any needed work first. On its next run Renovate may close its open proposals and delete its branches. Installed dependencies stay unchanged.
