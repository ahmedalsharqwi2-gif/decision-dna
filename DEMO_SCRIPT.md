# DecisionDNA - demo video script (DRAFT v1 for Ahmed's review; not recorded)

Target length: 4 minutes 30 seconds (hard limit 5:00; judges need not watch
beyond it). One continuous take per scene, screen capture of the dev site,
voiceover as written. No music with rights issues; no third-party trademarks
beyond the Atlassian products the app runs in.

RECORDING GATE: E1-E4 results are in (dev site, head 88e798c): panel renders
with violated/critical badges, R-REOPEN fired from a real reopen, replay
raised no duplicate, approval routed to fallback, Confirm created exactly one
labelled Jira issue (PAY-9). Each scene below still names the evidence it
depends on. Remaining unverified items the script must NOT claim: the
Confluence page trigger (C2), the hourly sweep (C3), Dismiss, Update
assumptions, the fallback recipient on a multi-user site, and the
second-confirm rejection (the UI hides the buttons after decision, so it was
never exercised on install - keep it out of the voiceover).

RISK ON CAMERA: verified on the dev site - the demo decision shows risk 45,
critical, violated. The badge and number may be shown and mentioned. Say
only "risk score 45 out of 100" (or whatever the panel shows at recording
time); the per-factor breakdown is not stored, so never promise viewers a
breakdown view.

Pre-recording setup (10 min, off camera):
1. Dev site at the final deployed bundle (the 88e798c-era build is superseded; deploy the final head first), `forge logs` tailing in
   a terminal, font large enough for video.
2. Project PAY with issues PAY-1 (status Done), PAY-2, PAY-3; Confluence
   space DEC with page 65686 titled "PAY rollout decision" containing a
   dated sentence ("We will migrate all EU tenants by March 2027.").
3. Fresh browser profile, only the needed tabs open; notifications off.

---

## Scene 1 - The problem (0:00-0:25)

Shows: a Confluence page with a decision paragraph, then a Jira board where
a linked issue sits reopened.

Say: "Every team has pages like this: a decision, written once, approved,
and forgotten. But the issue it depended on just got reopened, the release
slipped, and nobody re-read the decision. DecisionDNA watches the decision
itself."

## Scene 2 - Register and seed (0:25-1:00) [E2 PASS: panel renders]

Shows: open PAY-1, the DecisionDNA issue panel. Click "Load demo data (PAY,
synthetic)". Panel shows "Demo decision seeded" and the decision appears
under "All decisions in this project".

Say: "DecisionDNA lives inside Jira and Confluence. Here I am loading our
labelled synthetic demo decision: it links to three Jira issues and one
Confluence page as its evidence." (On camera: also show the "Register this
issue as a decision" form briefly, one click to open it.)

Note: the demo decision is SYNTHETIC-labelled on purpose; say "synthetic"
out loud. Never present seeded data as a customer case.

## Scene 3 - Drift happens (1:00-1:50) [E1 PASS: real reopen raised one signal, replay-safe]

Shows: transition PAY-1 from Done back to To Do. Switch to the `forge logs`
terminal: one line, `decision-dna: 1 new signal(s) for decision ...`.
Replay the same transition back and forth; point at the log: no duplicate
signal line.

Say: "I just reopened an issue this decision depends on. Within seconds the
drift engine, nine deterministic rules, no AI guessing, raises a confirmed
signal. And because signal writes are idempotent, replaying the same event
never double-raises."

Backup shot if the Confluence edit demo is smoother: edit page 65686's dated
sentence, save, same log line via the source-page-edited rule. BLOCKED until
the Confluence trigger (checklist C2) is verified on the install; if C2 is
not green by recording day, cut this backup and keep the Jira reopen only.

## Scene 4 - Panel and approval (1:50-3:00) [E2/E3/E4 PASS, one nuance below]

Shows: reload the PAY-1 panel. The decision section shows violated tone,
the signal row with severity. Click "Request approval" as a non-manager
account: routing goes to the fallback reviewer (the installer). Log in as
that reviewer (second browser profile prepared in advance), open the panel,
click Confirm. Show the created Jira issue, summary "[DecisionDNA] Drift
review: ...", labels decision-dna and drift-review. Click Confirm again:
state error, no second issue.

Say: "Signals never auto-resolve anything. A manager, or the configured
fallback reviewer, decides. Only then does the app file exactly one Jira
review issue, assigned for a human. Once decided, the panel offers no way
to decide again."

## Scene 5 - Why you can trust it (3:00-3:45)

Shows: terminal running `npm test` (113/113 passing), then the manifest
(scopes block visible: 7 scopes).

Say: "Every mutation is hash-chained into an audit log before it happens.
Confirmed drift comes only from structured event fields; a comment telling
the app to close a signal is just text to it. A hundred and thirteen unit
tests, lint clean, seven OAuth scopes, no external servers."

## Scene 6 - Close (3:45-4:20)

Shows: back on the panel, project-wide list with the violated decision on top.

Say: "Decisions drift quietly; DecisionDNA makes the drift loud, auditable,
and human-approved. Built on Forge for Codegeist 2026."

---

## Claim check for every spoken line

- "nine deterministic rules": unit-tested; E1 proves one fires on install.
- "within seconds": say only if the recorded trigger latency shows it;
  otherwise say "on the next event".
- "idempotent": E1 replay step proves it on camera.
- "fallback reviewer": E3 proved routing; on a one-user site, do not claim
  cross-user delivery.
- "exactly one Jira review issue": E4 proves it (PAY-9, labels on camera).
- second-confirm rejection: REMOVED from the script (never exercised on
  install; the UI hides the buttons).
- risk score: verified on install (45 on the demo decision). Say the number
  the panel actually shows on recording day; never claim a factor breakdown
  view, which is not persisted.
- "113 unit tests, lint clean": re-run npm test and forge lint the day of
  recording and use that output on screen.
- Anything not proven by recording day gets cut, not fudged.
