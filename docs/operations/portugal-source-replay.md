# Source-first Portugal calendar releases

Source acquisition is independent of product builds. The official SNL agenda
is periodically collected into a private, versioned Dropbox archive; the
archived 2026 source accepted for the current review is pinned by package
length, SHA-256, source manifest and the reviewed source hash. A new source or
new year requires new validation, not an update to a mutable "latest" pointer.
The archived rolling and annual feeds for 2027 remain evidence, not release
approval.

- **Product BUILD** and the Portugal v2 PR job run offline contract tests; these
  checks grant no release approval and never receive Dropbox credentials.
- **Portugal SNL calendar staging** restores the exact reviewed input, validates
  the full established reconciliation gate and retains its private staging
  archive. UI changes do not trigger this workflow.
- **Product publish staging** performs the complete baseline coverage, semantic
  and D1 package tests once on trusted main. **Portugal product v2 staging**
  separately validates its event-complete product on trusted main. Neither
  workflow fetches SNL or uses public GitHub artifacts for source-derived data.
  Private packages are filed by source commit, workflow run and attempt;
  immutable upload verifies content hash. The validation receipt, containing
  the source/package/file hashes, is written last. An incomplete directory
  without this receipt is not a validated release.
- The existing historical production pins and approval gates are untouched.
  A future production request must be explicitly bound to a validated private
  package and separately approved; a contract check or staging receipt cannot
  authorize D1 changes.

Before integrating a change to the source-dependent implementation, run the
full baseline and v2 staging build/validation recipes privately against the
same source archive and exact candidate code. Use
`node scripts/calendar/restore-archived-portugal-snl.mjs <new-output-dir> <local-archive-file>`
to rehearse without remote calendar access. Do not copy raw data or credentials
into the repository, CI artifacts or its logs. Verify calendar coverage,
five-language labels, release invariants and integrity of the private receipt
before considering the candidate for merge. If the archive is unavailable or
changed, fail closed; the previously published site stays available.
