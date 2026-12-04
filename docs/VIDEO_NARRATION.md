# DecisionDNA video narration (Charon) + subtitle plan

> Status note (2026-12-03): this is the earlier planned script (about 4:20). The final video is V6, 3:11 (190.67 s), 12 scenes; its narration is in the review package (video_script.md). Where the two differ, V6 wins.

Target: final video V6 runs 3 minutes 11 seconds (190.67 s), hard limit under 5:00 (official rules,
re-checked 2026-12-02). Narration voice: Charon (AI-generated). The published rules (checked
2026-12-03) contain no own-voice requirement and no synthetic-narration
prohibition. Footage: dev site,
recorded after gates G1-G5 in docs/DEMO_SCRIPT.md are
green. This file is the narration master; docs/video/narration.srt carries
the same text as timed subtitles.

Delivery notes for the voice render: calm, even pace (~145 words per
minute), short pause at every scene boundary, no music under the first
sentence of each scene. Every spoken line is claim-checked against
docs/DEMO_SCRIPT.md's claim list; nothing unverified at recording day gets
recorded, it gets cut.

## Scene 1 - The problem (0:00-0:25, ~37 words)

"Every team has pages like this. A decision, written once, approved,
forgotten. But the issue it depended on was just reopened, the release
slipped, and nobody re-read the decision. DecisionDNA watches the decision
itself."

## Scene 2 - Register and seed (0:25-0:55, ~44 words) [G2]

"DecisionDNA lives inside Jira and Confluence. I am loading our labelled
synthetic demo decision, synthetic, built for this demo, linked to three
Jira issues and a Confluence page as evidence. Registration takes one form,
and every registration is audited with its linked source."

## Scene 3 - Drift happens (0:55-1:35, ~36 words) [G2]

"I reopened an issue this decision depends on. The drift engine, nine
deterministic rules with no AI guessing, raised a confirmed signal on the
next event. Signal writes are idempotent, so a replayed event never
double-raises."

## Scene 4 - Risk, explained (1:35-2:05, ~50 words) [G2/G3]

"The decision's risk is a weighted score out of one hundred across six
factors, and you can see every factor's contribution: violations, evidence
criticality, dependencies, change severity, age, and review deadline. A
signal's severity and the decision's risk band answer different questions,
and the app says so."

## Scene 5 - Graph, impact, timeline (2:05-2:45, ~36 words) [G3]

"The evidence graph shows what the decision stands on. Impact analysis
traces which other decisions fall with it. And the timeline is the
decision's whole life, reconstructed from an append-only audit chain."

## Scene 6 - Human approval (2:45-3:30, ~46 words) [G2, G5]

"Signals never auto-resolve. Only a listed manager decides; everyone else gets a read-only view. Confirming files exactly one Jira review issue. The app blocks self-approval by design (enforced in code and unit-tested; not shown live with two accounts)."

Single-account wording (the one used): do not claim cross-user delivery or two-account isolation. Independent two-account live verification has not been performed.

## Scene 7 - Rovo analyst (3:30-4:00, ~42 words) [G4]

"The DecisionDNA Analyst agent explains drift, risk and impact in plain
language. It is strictly read-only: every claim is grounded in stored
records, with citations that open the real Jira issue. It can never approve
or change anything."

No-Rovo variant (if G4 is not green): cut Scene 7 entirely and delete
nothing else; Scene 8 starts at 3:30 instead, and its closing timing
stretches to 50 seconds. Never fake a Rovo answer.

## Scene 8 - Why you can trust it + close (4:00-4:20, ~40 words)

"Every mutation is written to a hash-chained audit trail. Seven
OAuth scopes, no external servers, one hundred ninety unit tests.
Decisions drift quietly. DecisionDNA makes drift loud, auditable, and
human-approved. Built on Forge, for Codegeist 2026."

## Compliance notes

- "on the next event" may be upgraded to "within seconds" ONLY if recorded
  trigger latency shows it.
- "audit trail"; never "tamper-evident" or "tamper-proof" (the chain check is unit-tested only).
- "one hundred ninety unit tests" must match the recording-day
  `npm test` output; re-record the number if the count changes.
- Subtitles: docs/video/narration.srt, same text, cue timings aligned to
  the scene windows above; shift cue boundaries to the actual footage cut
  points after recording, keeping text unchanged.
