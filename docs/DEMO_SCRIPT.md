# DecisionDNA - earlier planned demo script (superseded: the submitted video is the 0:59 live screen recording https://www.youtube.com/watch?v=gGSOu1FKSdg . The 2026-12-06 dense cut of V11, 3:07.9 (187.87 s), https://youtu.be/M1mXX2XXtuo, is the earlier longer cut and is not the submitted video; narration for it is in docs/VIDEO_NARRATION.md)

Earlier target length: 4 minutes 20 seconds (official hard limit: under 5:00,
public YouTube, English, shows the project functioning). One continuous
take per scene, screen capture of the dev site, voiceover as written.
No rights-encumbered music; only Atlassian product screens the app runs in.

This script supersedes an earlier draft. Two of its
caveats are now obsolete and must NOT be repeated: the per-factor risk
breakdown IS now persisted and shown (panel + pages), and the test count is
196. Everything still unverified at recording day gets cut, not
fudged.

RECORDING GATE (must be green at final head before rolling):
- G1: `forge lint` clean, final head deployed and install-upgraded.
- G2: Panel renders; demo seed loads; R-REOPEN fires from a real reopen;
  replay raises no duplicate; Confirm creates exactly one labelled issue.
  (Proven at head 88e798c as E1-E4; re-prove at final head.)
- G3: Project page + global page render; evidence graph interactive;
  impact + timeline return data for the demo decision.
- G4: Rovo agent answers on the site (subject to Rovo activation and the
  ROVO-1239 redeploy/reinstall caveat). If not green by recording day, cut
  Scene 7 and its mention in Scene 8 - do not fake a Rovo answer.
- G5: Second test account available for the non-manager/manager split; if
  not, shoot the single-account variant marked below and say nothing about
  cross-user delivery.

Pre-recording setup (10 min, off camera):
1. Final head deployed, `forge logs` tailing, large font.
2. Project PAY with PAY-1 (Done), PAY-2, PAY-3; Confluence space DEC with a
   dated decision page.
3. Fresh browser profile, only needed tabs, notifications off.
4. Second profile logged in as the manager account (for G5).

---

## Scene 1 - The problem (0:00-0:25)

Shows: Confluence page with a decision paragraph; a Jira board where a
linked issue sits reopened.

Say: "Every team has pages like this: a decision, written once, approved,
forgotten. But the issue it depended on was just reopened, the release
slipped, and nobody re-read the decision. DecisionDNA watches the decision
itself."

## Scene 2 - Register and seed (0:25-0:55) [G2]

Shows: PAY-1, DecisionDNA issue panel. Click "Load demo data (PAY,
synthetic)"; the decision appears. Briefly open the register form.

Say: "DecisionDNA lives inside Jira and Confluence. I'm loading our
labelled synthetic demo decision - synthetic, built for this demo - linked
to three Jira issues and a Confluence page as evidence."

## Scene 3 - Drift happens (0:55-1:35) [G2]

Shows: transition PAY-1 Done -> To Do. `forge logs`: one new-signal line.
Replay the transition: no duplicate.

Say: "I reopened an issue this decision depends on. The drift engine - nine
deterministic rules, no AI guessing - raised a confirmed signal on the next
event. Signal writes are idempotent, so a replayed event never double-raises."

## Scene 4 - Risk, explained (1:35-2:05) [G2/G3]

Shows: the panel's risk badge with band, and the per-factor breakdown under
it. Then the project page overview: risk distribution, review queue.

Say: "The decision's risk is a weighted score out of one hundred across six
factors, and you can see every factor's contribution - violations, evidence
criticality, dependencies, change severity, age, and review deadline. A
signal's severity and the decision's risk band answer different questions,
and the app says so."

## Scene 5 - Graph, impact, timeline (2:05-2:45) [G3]

Shows: the evidence graph (zoom, click a node), impact analysis listing
downstream decisions with paths, the decision timeline from the audit chain.

Say: "The evidence graph shows what the decision stands on. Impact analysis
traces which other decisions fall with it, and the timeline is the decision's
life, reconstructed from an append-only audit chain."

## Scene 6 - Human approval (2:45-3:30) [G2, G5]

Shows: as a non-manager, the panel is read-only for approvals. As the
manager: Confirm -> exactly one Jira review issue, labelled decision-dna and
drift-review. Show dismissal requires a typed reason.

(Single-account variant: show the read-only state explanation and the
confirm flow as the installer-fallback reviewer; do not claim cross-user
delivery.)

Say: "Signals never auto-resolve. Only a listed manager decides - everyone
else gets a read-only view. Confirming files exactly one Jira review issue.
Dismissing needs a reason, on the record."

## Scene 7 - Rovo analyst (3:30-4:00) [G4]

Shows: Rovo chat, ask "Which approved decisions are at risk?" The agent
answers with the demo decision, its risk score and band, and citations that
open the real Jira issue.

Say: "The DecisionDNA Analyst agent explains drift, risk and impact in plain
language - strictly read-only, every claim grounded in stored records with
citations. It can never approve or change anything."

## Scene 8 - Why you can trust it + close (earlier plan, 4:00-4:20; superseded)

Shows: audit timeline view; manifest scopes block (7 scopes, no external
permissions).

Say: "Every mutation is written to a hash-chained audit trail.
Confirmed drift comes only from structured fields - hostile comment text is
just text. Seven OAuth scopes, no external servers, 202 unit tests.
Decisions drift quietly; DecisionDNA makes the drift loud, auditable and
human-approved. Built on Forge for Codegeist 2026."

---

## Claim check for every spoken line

- "nine deterministic rules": test/rules.test.ts; G2 proves one fires live.
- "on the next event": safe phrasing; upgrade to "within seconds" only if
  recorded trigger latency shows it.
- "idempotent": G2 replay step on camera.
- "six factors / breakdown shown": persisted riskFactors, panel + pages UI.
- "exactly one Jira review issue": G2 (previously PAY-9 at head 88e798c).
- "read-only for non-managers": G5 two-account shot, or cut the claim.
- "strictly read-only agent with citations": manifest GET-only actions; G4.
- "202 unit tests": re-run `npm test` on recording day, use real output.
- "audit trail": do not say tamper-evident or tamper-proof; the chain check is unit-tested only and the app has no screen that runs it.
