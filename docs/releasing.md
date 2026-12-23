# Release Blood Anything

Releases are manual. Preparing artifacts does not publish to GitHub or npm, change repository visibility, install a global skill, or update Homebrew. Keep the skill in this repository. The npm identity is `@vincentkoc/blood-anything`. Never publish or install the unrelated unscoped registry package.

## Qualify a candidate

Use a clean, reviewed commit with Node 24+. Follow the [contributor checks](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md), including the installed package smoke test, TypeScript declarations, all native selftests, isolated Homebrew harness and project-local skill check. Run the macOS and Linux matrix when available. Report unavailable hosts or blocked CI explicitly. A successful local run does not prove the other platform.

Confirm that `package.json`, the lockfile and Python metadata agree on the version. Review the license, examples, complete publishable history and package files for private data. Keep generated workspaces, credentials, logs and recordings outside the artifacts. Commit the reviewed files before preparation. Do not change files between validation and preparation.

```sh
node scripts/check_distributions.mjs
npm run release:prepare -- /absolute/path/to/new-release-directory
```

The script requires a clean checkout and a new directory outside it. It creates a source archive from the full commit ID, packs a clean extraction of that archive, checks the npm file list, and writes `release.json` plus `SHA256SUMS`. It does not install dependencies or run lifecycle hooks. Keep these artifacts unchanged through review and publication. Recompute their checksums before uploading. Source archives contain the committed source. The npm archive contains the public CLI resources and license.

## Publish only after approval

1. Confirm the intended repository visibility and approved history. Verify anonymous access after any authorized visibility change.
2. Re-read the candidate commit and version. Create an annotated `vVERSION` tag at that exact commit and verify the remote tag. Never move or overwrite an existing release tag.
3. Create the GitHub release for that tag with the reviewed npm archive, source archive, `release.json` and `SHA256SUMS`. Download the published assets as an unauthenticated consumer and compare checksums. Verify the release points at the approved commit.
4. Publish the reviewed npm archive only with working authorization for `@vincentkoc`. Use `npm publish /path/to/vincentkoc-blood-anything-VERSION.tgz --access public --registry https://registry.npmjs.org/ --ignore-scripts`. An authentication failure blocks npm publication. It does not authorize credential or billing changes. Verify registry identity, version and integrity, then run the installed example and typed consumer against the registry archive.
5. Add the stable Homebrew `url` and `sha256` from the verified immutable source release asset in a separate reviewed change. Keep the compiler resources pinned. Run `brew ruby -- scripts/test_formula.rb BLOOD_ARCHIVE SOURCE_ARCHIVE NODE_BIN` to verify and install both the stable archive and HEAD in isolated prefixes. Then dispatch the manual `homebrew-smoke.yml` workflow on the exact reviewed main commit to verify an actual public tap install on a fresh macOS runner. The workflow uses no checkout credentials and must pass before claiming that public install was verified. The current stable formula pins the 0.1.0 source asset. Keep its URL, version and checksum synchronized for later releases.
6. Update install instructions to the verified channels. Pin Git examples to the published tag, advertise scoped registry commands only after registry verification, and remove `--HEAD` only after the stable formula passes. Record the actual release date and channel availability in the changelog.

GitHub release, npm publication, Homebrew installation and skill-directory discovery are separate results. Report each independently. The repository skill needs no second repository, global installation or directory submission. A directory listing remains unverified until its entry is observable.

## If a step fails

Stop that channel and preserve its exact result. Check for an existing matching tag, release or registry version before retrying. Do not delete or replace published artifacts to hide a failed check. Fix source through a new reviewed commit and version when already-published bytes would change. Leave working Git installation instructions available while a registry or stable formula is blocked.
