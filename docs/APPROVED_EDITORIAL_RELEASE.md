# Approved editorial release: Dropbox → static assets → one Worker
This is a candidate cutover, not an instruction to change the live Worker immediately. Keep the existing deployment and published calendars intact until the first exact edition and the cutover are authorized.

## Release boundary
1. Keep author Markdown originals and drafts private in Dropbox. Once the owner has reviewed the exact file ID, revision and raw SHA-256, store an independent immutable byte-for-byte snapshot in the approved-edition archive. Use the same hash for the snapshot; do not overwrite an existing approved snapshot. Keep the last edition archive for later code-only builds.
2. The protected production Build configuration pins the exact approval JSON and its SHA-256 independently of content. The approval entries identify original and archived file/revision, canonical observance/profile identity, slug and locale. A file's flag, current name or latest revision is never permission. The only approved locale for this first implementation is pt-PT. A missing, changed, corrupt or inaccessible snapshot aborts the build; the live previous version is unchanged. The production read credential is dedicated to the approved archive with files.content.read access only, never the runtime or preview environment. Do not copy broad Dropbox credentials or enable anonymous sharing.
3. The Build commands acquire the pinned snapshots, render static HTML once, inject only public routing metadata into Next, run OpenNext, and insert assets into the exact built package. The version receipt verifies the route set, all hashes and full bundle before upload. The public route is /pt/santo/<slug>, with transparent source references and the subscription guide. Direct static assets need no Dropbox request or Worker invocation. The index is explicit locale and canonical identity; public sitemap includes approved assets only. Private previews have noindex and cannot be uploaded by the release wrapper.
4. Production cutover (after exact approval, free-tier headroom and rehearsal): configure **one** existing Workers Build pipeline, build command npm run cloudflare:release:build, deploy command initially npm run cloudflare:release:upload so a version is prepared but not activated. Verify the exact version, canonical HTTPS, static route, site journey, and rolling calendar UIDs in isolated validation; promote only within the approved scope. Prefer version rollback to replacing content manually. Do not use manual direct Wrangler deploy/upload or competing CI release routes for production. The old package commands remain during preparation; at authorized cutover make the trusted path the sole deployment procedure and restrict deployment credentials accordingly. No deploy command or build configuration is switched by this change.

## Protected build-only inputs
- SDD_EDITORIAL_APPROVAL_JSON: exact approval document, schemaVersion 1, edition slug, scope approved-for-publication, entries each with sourceId, revision, sha256, slug, locale, observanceId, profileId, snapshotId, snapshotRevision.
- SDD_EDITORIAL_APPROVAL_SHA256: independent approved raw JSON digest.
- SDD_EDITORIAL_DROPBOX_APP_KEY, SDD_EDITORIAL_DROPBOX_APP_SECRET, SDD_EDITORIAL_DROPBOX_REFRESH_TOKEN: dedicated read-only archive access, not regular editing credentials. These are removed before invoking Next or the upload subprocess.
- WORKERS_CI_BRANCH: must be main. No preview secrets or public source refs, build logs or archived unapproved artifacts. Keep explicit D1/calendar release gates separate.

Test locally using node --test scripts/editorial/test-approved-edition.mjs. Test-only fictional packages, not real author drafts, may be used for OpenNext/Miniflare browser rehearsals. No actual source data are included in this repository. Do not promote private previews, even if a local rehearsal is green. This first adapter bounds an edition to 100 records; for a larger catalogue, use an immutable, hash-verified archive package and verify Cloudflare Free asset limits rather than increasing fetch fan-out.

## Candidate schema v2: explicit multilingual static editions
The legacy schema v1 remains valid and Portuguese-only. The optional schema v2
uses the same exact approved bytes and snapshot guard, accepts PT-PT, EN, ES and
IT only (current launched locales), and requires separately reviewed entries.
Each translation binds `masterSha256` to the exact approved Portuguese master,
the same canonical person/observance and `calendarContext` (tradition and country;
null means global). Each locale has its own static route, canonical URL, source
heading and editorial label; reciprocal alternate links only point at included
approved variants. The new quality gate checks five paragraphs, 220–300 words,
two source hostnames, equivalent source URLs and length relative to the master.
These are structural checks, not a substitute for factual or linguistic review.

All expected locale directories and assets are hashed in one release receipt;
the build aborts on collision, missing assets or invalid language context.
Private previews have noindex and no sitemap and cannot pass the production
receipt check. The calendar subscription guide receives explicit locale and
jurisdiction without deriving one from the other. Legacy URLs are retained;
any future canonical migration must separately validate redirects and indexing.

Schema v2 is not a request to change production build commands or publish real
content. Before large batches, bind each approved member of a private
content-addressed archive to a reviewed revision/package digest and verify the
whole package, so per-file network fan-out does not grow with the editorial
catalogue.

## Candidate bounded batch archive
For an approved edition (up to 100 entries), carry independent snapshot bytes
in one immutable private Dropbox JSON object with fields `schemaVersion: 1`,
`edition`, `approvalDigest`, and `members` (each exactly `id, revision, base64`).
Snapshot id, revision and raw SHA-256 must still match each separate approved
entry. The archive is a delivery envelope, not approval of any content.
The protected build-only `SDD_EDITORIAL_ARCHIVE_PIN_JSON` pins exactly
`schemaVersion: 1, id, revision, sha256, approvalDigest`. This variable is
stripped from the Next/build/upload environment just like all other editorial
secrets. Create and review the archive privately before pinning it, never in
GitHub. If configured, the archive reader downloads exactly that revision once,
bounds the response, checks the complete archive digest, rejects extras and
duplicates, verifies every member, and supplies the same strict compiler.
An invalid archive pin or inaccessible archive aborts without fallback to
mutable files or adding a partial edition. Previous production is unchanged.
The legacy exact-snapshot reader remains for existing configurations.
The catalogue must still be a complete reviewed edition; later archive
partitioning and Cloudflare asset-budget validation are separate from this
bounded improvement. No live credentials or configuration are changed here.

## Continuous catalogue: preserve all previously published routes
The release wrapper requires explicit protected `SDD_EDITORIAL_CONTINUITY_MODE`.
For the first separately authorized static release only, use `first-edition`
with no predecessor configuration. For every subsequent release use
`retain-published` and independently pin the last published approval bytes
(`SDD_EDITORIAL_PREDECESSOR_JSON`, `SDD_EDITORIAL_PREDECESSOR_SHA256`).
The new approval and archive are the **complete** retained inventory, not just
a delta. Reject disappearing routes, changed canonical identities/contexts, and
schema downgrades before reading archives or building. Changes to content still
require an explicit approval of the replacement revision. Deliberate route
retirement or identity migrations require a separate release decision; this
guard does not enable them. The digest of this continuity check binds both
the build receipt and upload verification. Do not select first-edition to
work around a missing or invalid last-published pin.
