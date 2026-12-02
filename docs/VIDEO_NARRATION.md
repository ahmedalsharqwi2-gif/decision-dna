# DecisionDNA video narration (Charon) + subtitle plan

Target: 4 minutes 20 seconds total, hard limit under 5:00 (official rules,
re-checked 2026-12-02). Narration voice: Charon (synthetic), authorized by
the owner's directive section 12; the published rules contain no own-voice
requirement and no synthetic-narration prohibition. Footage: dev site,
recorded by the integrator after gates G1-G5 in docs/DEMO_SCRIPT.md are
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

"Signals never auto-resolve. Only a listed manager decides; everyone else
gets a read-only view. Confirming files exactly one Jira review issue.
Dismissing needs a reason, on the record. Here, a second account without
manager rights sees the same signal but cannot act on it."

Single-account variant (if G5 is not green): replace the last sentence with
"This account is not a listed manager, so the approve control stays out of
reach." Do not claim cross-user delivery in that variant.

## Scene 7 - Rovo analyst (3:30-4:00, ~42 words) [G4]

"The DecisionDNA Analyst agent explains drift, risk and impact in plain
language. It is strictly read-only: every claim is grounded in stored
records, with citations that open the real Jira issue. It can never approve
or change anything."

No-Rovo variant (if G4 is not green): cut Scene 7 entirely and delete
nothing else; Scene 8 starts at 3:30 instead, and its closing timing
stretches to 50 seconds. Never fake a Rovo answer.

## Scene 8 - Why you can trust it + close (4:00-4:20, ~40 words)

"Every mutation is hash-chained into a tamper-evident audit log. Seven
OAuth scopes, no external servers, one hundred sixty-five unit tests.
Decisions drift quietly. DecisionDNA makes drift loud, auditable, and
human-approved. Built on Forge, for Codegeist 2026."

## Compliance notes

- "on the next event" may be upgraded to "within seconds" ONLY if recorded
  trigger latency shows it.
- "tamper-evident", never "tamper-proof".
- "one hundred sixty-five unit tests" must match the recording-day
  `npm test` output; re-record the number if the count changes.
- Subtitles: docs/video/narration.srt, same text, cue timings aligned to
  the scene windows above; shift cue boundaries to the actual footage cut
  points after recording, keeping text unchanged.
