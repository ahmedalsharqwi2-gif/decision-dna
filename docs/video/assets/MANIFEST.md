# Video assets manifest (editor handoff)

For the editor building the 4:20 competition video from dev-site footage.
Narration master: docs/VIDEO_NARRATION.md. Subtitles: docs/video/narration.srt.
Recording gates G1-G5 in docs/DEMO_SCRIPT.md must be green before the
matching scene is shot. Every overlay that names a number must match what
is on screen in that take.

Style: dark overlays matching the Atlassian dark theme, white text,
accent colors as in the SVGs (blue #4C9AFF, green #36B37E, amber #FFAB00,
red #FF5630, purple #998DD9). Lower-third callouts, 12-18% of frame
height, fade in/out 8-10 frames. Diagram inserts full-frame with a slow
1.0 -> 1.05 zoom (Ken Burns), never faster.

## Assets produced (this directory)

| File | What it is | Used in |
| --- | --- | --- |
| graph-diagram.svg | Evidence-graph illustration (decision, 4 evidence nodes, red reopened edge, downstream decision, risk badge) | Scene 5 insert, optional Scene 1 cold open |
| drift-flow.svg | 7-step drift detection flow diagram | Scene 3 insert |
| timeline.svg | Audit-chain timeline illustration (7 events) | Scene 5 second insert or Scene 8 background |
| narration.srt (../) | 24-cue English subtitles, scene-window timings | whole video; shift to cut points |

All three are honest illustrations of the real data model (the demo seed's
actual structure), captioned as illustrations on the asset itself; the
real UI is always shown as screen footage, never replaced by a mockup.
No fabricated screens anywhere in the video.

## Scene-by-scene overlay and callout specs

### Scene 1 - The problem (0:00-0:25)
- 0:00-0:03: cold open on the Confluence decision page footage; overlay
  lower-third: "Decisions get written. Reality moves on." (static)
- 0:08-0:17: cut to Jira board, reopened issue highlighted with a red
  outline callout (rounded rectangle, 3px #FF5630, gentle pulse) around
  the reopened issue card; callout label: "reopened 2 weeks later".
- 0:17-0:24: overlay: "DecisionDNA watches the decision itself." Fade to
  product name card (text only, no logo asset produced).

### Scene 2 - Register and seed (0:25-0:55) [G2]
- 0:26-0:36: panel footage; callout arrow to the seed button:
  "synthetic demo data, labelled as such" (the honesty callout; keep
  visible through the seed click).
- 0:46-0:54: callout on the register form: "registration is audited with
  its linked source".

### Scene 3 - Drift happens (0:55-1:35) [G2]
- 0:55-1:05: issue transition footage; red outline callout on the status
  change: "PAY-3: Done -> To Do".
- 1:05-1:17: INSERT drift-flow.svg full-frame (~6s), then cut to the real
  `forge logs` tail with the new-signal line highlighted (amber
  underline callout).
- 1:17-1:34: replay transition footage; overlay: "replayed event: no
  duplicate signal" with a green check glyph.

### Scene 4 - Risk, explained (1:35-2:05) [G2/G3]
- 1:35-1:48: panel risk badge close-up (controlled zoom 1.0 -> 1.4 on the
  badge); callout: "weighted score, six factors".
- 1:48-1:58: breakdown section footage; six small label callouts, one per
  factor row, appearing in narration order (violations, evidence
  criticality, dependencies, change severity, age, review deadline).
- 1:58-2:04: overlay: "severity != risk band. The app says so."
  (wording as on screen; do not improvise a different symbol.)

### Scene 5 - Graph, impact, timeline (2:05-2:45) [G3]
- 2:05-2:14: real graph footage (zoom/pan as recorded); callout on a red
  edge: "confirmed drift".
- 2:14-2:24: impact analysis list footage; callout: "which decisions fall
  with this one".
- 2:24-2:34: INSERT timeline.svg full-frame (~5s) OR stay on the real
  timeline view if the take is clean; the insert is the fallback.
- 2:34-2:44: real audit timeline footage; callout: "append-only,
  hash-chained".

### Scene 6 - Human approval (2:45-3:30) [G2, G5]
- 2:45-2:54: non-manager view footage; overlay: "read-only unless you are
  a listed manager". (Cut if G5 not green; use single-account variant
  per docs/VIDEO_NARRATION.md.)
- 2:54-3:06: manager confirm footage; callout on the created Jira issue:
  "exactly one review issue, labelled decision-dna + drift-review"
  (labels as shown on screen).
- 3:06-3:29: dismissal attempt footage; callout: "dismissal needs a
  reason, on the record".

### Scene 7 - Rovo analyst (3:30-4:00) [G4]
- 3:30-3:41: Rovo chat footage; callout on the question box: the exact
  question asked in the take.
- 3:41-3:52: answer footage; callout on a citation link: "every claim
  cites the real record"; click-through shot of the citation opening the
  Jira issue.
- 3:52-3:59: overlay: "strictly read-only. It can never approve or
  change anything."
- If G4 not green: scene cut per narration master; never fake an answer.

### Scene 8 - Trust + close (4:00-4:20)
- 4:00-4:08: audit timeline footage (or timeline.svg as background at
  20% opacity behind text); overlay: "tamper-evident audit chain"
  (never "tamper-proof").
- 4:08-4:13: manifest scopes footage or plain text card: "7 OAuth scopes.
  No external servers." plus test count card: "162 unit tests" - must
  match recording-day `npm test` output.
- 4:13-4:20: closing card: "DecisionDNA. Built on Forge, for Codegeist
  2026."

## What the editor still needs from the dev site (integrator)

- All screen footage per DEMO_SCRIPT.md scenes at 1080p or better,
  browser chrome hidden, large font. [PENDING LIVE: H]
- `forge logs` capture of the signal line during Scene 3's take.
- The exact on-screen wording of the risk badge, factor rows, issue
  labels and Rovo citation, so overlays quote them verbatim.
