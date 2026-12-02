# DecisionDNA — repo-readiness list

What the GitHub repo (ahmedalsharqwi2-gif/decision-dna) needs before judges
or outside readers see it. Ordered by importance. Status originally recorded at head 4d66b6f (historical). Items below were re-checked during the final pass; see docs/COMPLETION_MATRIX.md for current status.

## Must have

1. Merge dev/decision-dna content into a readable main/default branch, or
   set the default branch to the integration branch. Right now everything
   lives on dev/decision-dna only.
2. README.md front page: it currently documents the tiers and internals;
   add a top section with the one-paragraph pitch, a screenshot from the
   real install (panel), the 30-second "what it does", and links to
   ARCHITECTURE_WRITEUP.md and INTEGRATOR_COMMANDS.md.
3. Screenshot(s) from the dev install (panel empty state now, populated
   state after seed verification). Real captures only, no mockups.
4. License decision stays "UNLICENSED" while judged (Marketplace
   listing/licensing blocks the developer-console sharing link judges use).
   After judging, choose a real license explicitly; do not leave it vague.
5. docs/COMPLETION_MATRIX.md brought up to date with the Tier 1 + Tier 2
   deliveries, the lint rounds, and the install verification status
   (sections A-D verified, E blocked on seed).
6. Remove or relocate build artifacts that do not belong in a clean repo:
   test-output.txt is committed at the root deliberately as evidence; keep
   it, but move to docs/verification/ with a one-line README pointer.

## Should have

7. CI: a GitHub Actions workflow running npm ci + npm test on push. The
   test suite is local-only today; CI makes the 90/90 claim reproducible by
   anyone.
8. The dev-only seed function (webtrigger) from REAL_INSTALL_CHECKLIST.md
   option 1, so section E verification can run; clearly labelled dev-only.
9. CONTRIBUTING note: branch model (dev/decision-dna, integrator pushes,
   build team never pushes), the no-secrets rule, and the free-tier rule.
10. Issue templates or a KNOWN_LIMITATIONS.md: seeded flows unverified,
    decision-creation UI not built, panel actions beyond empty state
    untested on install.

## Nice to have

11. Architecture diagram (one PNG/SVG) matching ARCHITECTURE_WRITEUP.md.
12. A short demo script (5 steps) for the judge walkthrough once section E
    is verified.
13. Git tags per milestone (tier1, tier2, install-verified) so the history
    is navigable.

## Explicitly do NOT do

- Do not list on the Marketplace or add app.licensing while judged.
- Do not publish screenshots or logs containing real account data beyond
  what the dev site already shows.
- Do not claim seeded end-to-end flows work on a real install until
  section E of the checklist has actually run.
