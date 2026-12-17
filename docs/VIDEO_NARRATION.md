# DecisionDNA video narration (AI-generated voice) + subtitle plan

> Status note (2026-12-03, updated 2026-12-17): this is the earlier planned script (about 4:20). The submitted video is the 0:59 live screen recording https://www.youtube.com/watch?v=gGSOu1FKSdg (unlisted, viewable by link). The 2026-12-06 dense cut of V11, 3:07.9 (187.87 s), 12 scenes, https://youtu.be/M1mXX2XXtuo, is the earlier longer cut and is not the submitted video; its narration is the section "Final video V11: spoken narration, scenes 1-12" at the end of this file.

Target: the final published cut runs 3 minutes 7.9 seconds (187.87 s), hard limit under 5:00 (official rules,
re-checked 2026-12-02). Narration voice: AI-generated. The published rules (checked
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

Single-account wording (the one used): do not claim cross-user delivery or two-account isolation in the video. A partial two-account read-only run exists from 2026-12-07 (docs/verification/isolation-2026-12-07/); it is not shown in the video.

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
- (Superseded: the published V11 audio below does not state a test count; the repository count is 197/197 at the current head.) "one hundred ninety unit tests" must match the recording-day
  `npm test` output; re-record the number if the count changes.
- Subtitles: docs/video/narration.srt, same text, cue timings aligned to
  the scene windows above; shift cue boundaries to the actual footage cut
  points after recording, keeping text unchanged.

## Final video V11: spoken narration, scenes 1-12

The text below is what the V11 audio says (checked against a transcript of each scene audio file on 2026-12-04; spelling of product names, punctuation and number words normalized). Scenes 1-11 use one AI-generated voice; scene 12 uses a second AI-generated voice. Footage is a time-lapse of real screenshots, not a continuous recording.

Scene 1: Your team approved a critical decision. Weeks later, the evidence changed. But the decision didn't. What if your decisions could detect when their foundations were no longer valid?

Scene 2: DecisionDNA. When evidence changes, decisions should know.

Scene 3: DecisionDNA is a Forge app for Jira and Confluence. It brings continuous drift detection, evidence-linked decisions, explainable risk scoring, dependency and impact analysis, human-controlled governance, read-only Rovo intelligence, and an audit trail.

Scene 4: Here is the decision before anything changes. It is clear, risk is zero, and it is linked to a supporting Jira issue as evidence.

Scene 5: Now the supporting issue is reopened. In this first example, DecisionDNA detects the change, raises a signal, and recalculates risk. Recorded risk moves from zero to forty-five, and the decision is marked violated.

Scene 6: Risk is explainable. Weighted factors show why the score moved. The evidence graph links the decision to its evidence and assumptions, and impact analysis follows recorded dependencies.

Scene 7: Ask Rovo a question and it answers from the registry, with cited evidence and an explanation of the risk. Rovo is read-only. When asked to change a decision, it must decline.

Scene 8: A human stays in control. A manager confirms, and the app creates a Jira review task. The app blocks self-approval by design.
(Disclosure, 2026-12-07: exception. A requester who is the sole authorized reviewer may act, and the audit entry records it as the sole authorized reviewer. The published video does not state this exception.)

Scene 9: Now a second example, a separate test decision called PAY. A signal at risk thirty-five is dismissed by a reviewer, and the reviewer must enter a reason. Risk drops from thirty-five to zero because the signal no longer counts. Dismissing does not fix the underlying issue, and the audit trail records every event.

Scene 10: DecisionDNA keeps its own independent record of every decision, separate from the issue itself: the registry, the evidence graph, the review queue and the audit history. Demo data is synthetic and clearly labelled.

Scene 11: DecisionDNA also brings evidence-aware decision governance directly into Confluence. When supporting documentation changes, it flags potential drift without automatically declaring a violation. Confirmed violations require human review. Jira and Confluence maintain independent decision registries, preserving clear data boundaries.

Scene 12: Permissions are bounded, changes need human approval, and every action is written to the audit log. Demo data is synthetic and separate from real data. To try it, open the install link, select an Atlassian site, then choose a Jira project and see it work.
