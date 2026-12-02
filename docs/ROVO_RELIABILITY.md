# Rovo first-attempt failures at 15:00:16Z (2026-12-02): investigation

Raw Forge log lines: `docs/verification/rovo-forge-logs-2026-12-02T1500.txt` (development environment, `forge logs`).

## What the logs show
- 15:00:16.793Z `dd-risk-breakdown` returned ok=false, and 15:00:16.975Z `dd-impacted-decisions` returned ok=false. Two other actions in the same second (`dd-decisions-for-review`, `dd-drift-signals`) returned ok=true.
- About 2.5 seconds later (15:00:19.3Z to 19.6Z) the same two actions returned ok=true with citations (1 and 2).
- Both failures went through the action wrapper (the log line is written only after the action returns a result), so they were not rejected earlier by the missing-parameter check or the project access gate, and they were not thrown exceptions.
- The log line at that time did not record the error text, so the reason for ok=false is not in the logs.

## Conclusion (inferred, not proven)
The actions were called in parallel on the first attempt and returned a not-ok result; the same actions succeeded on the retry seconds later. A plausible cause is that the first call carried a decision reference that did not resolve (the agent corrected it on the retry), or a transient storage read. Neither is proven. The root cause is not established.

## What changed
The wrapper now logs the error text (first 160 characters) for any not-ok result, so a repeat would be diagnosable from Forge logs alone.

## Not done
A fresh live reproduction needs Rovo chat messages, which draw on the nearly exhausted free Rovo credits. It was not run, by the instruction not to spend the remaining credit. No new evidence is claimed.
