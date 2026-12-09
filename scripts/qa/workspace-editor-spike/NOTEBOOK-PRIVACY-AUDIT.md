# 05B.4e — Static privacy review (2026-12-06)
Scope: PR 426, baseline 585b5ab. QA only. This is a static review, not a passed security gate.

## Findings and remediation
- High: initial login could mount a parked draft before server confirmation of the project. Require a fresh server read before mounting, including on reauthentication. The initial project selector is a fixed two-project allowlist, not a user-controlled path.
- High: an authoritative READ_ONLY/NOT_FOUND/CONFLICT refresh could leave the editor visible after project access failed. Retire the surface and isolate the local draft through the existing forced transition. Stale failures must not trigger retirement.
- Medium: issued projections captured the full index in closures even after invalidation. Keep only a generation token in wrappers and release the backing index on clear. Previously returned values held by callers cannot be retroactively erased; DOM consumers must scrub them.
- Medium: Firestore memory cache persisted in the same SDK application across account transitions. Confirm sign-out, close the old app/Firestore instance and initialize a fresh demo client before offering login. Never restore an old client after failed teardown.
- Medium: queued events on hidden/destroyed picker could search again. Guard refresh and selection; suppress raw exception details in authorized mode.
- Medium: failed mounting could leave partial DOM; destroy the surface if the editor/host mount fails. Guard deferred token renewal against a retired driver.
- UX: allow choosing either fixed QA project on login so a parked draft is not inaccessible solely because the default project is missing or capacity is reached.

## Boundaries reviewed
- Actual SDK reads use getDocFromServer/getDocsFromServer, canonical UID paths, bounded collection queries, project before/after and verified claims. No write command from the authorized selector; historical capture remains synthetic-only.
- QA endpoint disabled by default, demo project and loopback hosts required, CSP restricts connections. Candidate rules untouched; owner-scoped legacy child reads are intentionally broader than the notebook adapter's project check. This is not a security boundary for production.
- Per-tab memory-only auth, Firestore cache and draft vault. No cross-tab draft synchronization, global logout or durable recovery. An offline hint is not proof of connectivity; remote revocation is not instantaneous. A local draft is not a remote save.
- Static review cannot establish WebKit layout, mobile behavior, race timing, SDK behavior or absence of all leaks. Browser devtools, copied content and references already returned cannot be retroactively scrubbed. No claim of complete memory erasure. Natural expiry and remote project mutation without refresh remain limitations.
- Existing and additional unit, emulator and Chromium/WebKit tests are written but not executed in this cut. Run the accumulated suite only after maintainer authorization. Do not merge, deploy, or change production rules until appropriate gates are approved.

## G5.6 — Deferred static remediation
- A synchronous catalogue search or selection can trigger invalidation while still on the call stack. Guard publication by visibility, disposal and generation; authorized close always clears, even if preserve is requested.
- Authoritative denial stays terminal through connectivity events and manual invalidation; no retry without fresh scope.
- Hide the retiring surface before cleanup, erase captured form values including editor recovery fields, attempt each independent teardown step even after a failure, and suppress raw error details. Account/project/pagehide paths retire old scope and attempt SDK closure independently.
- New regressions written for denial and cleanup failure; browser validation remains deferred by maintainer instruction. No formal privacy gate approval; native IME and references already copied outside the DOM are not proven erased.

## G5.7 — Deferred editor and evidence review
- Retired Tiptap surfaces reject document-changing transactions and late commands, clipboard and composition callbacks; teardown cancels pending composition completion before attempting selection memory. Selection-memory failure cannot prevent editor destruction.
- Recovery keeps the latest complete bounded candidate if a newer capture exceeds the budget or is invalid, and marks that the evidence is incomplete. A finished/discarded episode resets the incomplete flag; this evidence is not replayable. The legacy oversized-envelope fallback remains explicitly incomplete.
- Three additional recovery regressions written. No workflow or tests launched; real native IME and teardown behavior remain unverified for this cut. Persistent CAS and storage rules unchanged.

## G5.8 — Deferred save and local writer review
- Local text and candidate flush now recheck settlement after promise finalization and observer callbacks; newly staged evidence cannot inherit an older positive result. No additional remote writes or CAS schema changes.
- Save controller coalesces reentrant notifications, skips removed observers, and stops publication if a subscriber closes the controller. An already-clean identical payload does not generate another notification.
- Four regressions written for settlement races and observer closure/reentrancy. IndexedDB/journal authorization and CAS contracts inspected, not changed in this cut. No tests or workflow executions; runtime confirmation deferred.

## G5.9 — Deferred browser assertion review
- Compared visual smoke, SDK and persistent browser scenarios with current components and fixtures. Private result options and permanent category options are distinct. The literal query matches the indexed note body.
- QA probes inspect hidden DOM and form values, and check the actual retired article/editor handles, including the second article after reconnect, deleted project and discarded recovery field. Project checks use project-specific markers because library records can legitimately be owner-wide.
- Context routes cover all SDK tabs, service workers blocked for isolated contexts. Persistent conflict asserts number of requests as well as final revision; autosave gate releases even on arrival failure. No timeout increased or existing privacy check relaxed. Synthetic composition events are not physical keyboard evidence.
- No test run; static review only. G5 remains open pending explicit authorization; no production rules or runtime changes.

## G5.10 — Cross-cut closure before validation
- Reconciled the accumulated G5.5–G5.9 changes against current picker, editor, presentation host, authorized read session, draft vault, persistence contracts and browser assertions. Scope is the repair series, not all 267 PR files.
- Parking the canonical draft is independent of best-effort evidence capture. On capture failure preserve the model with an explicit incomplete marker; never replay evidence. Failed login/project transitions also retire a surface already mounted for the failed session, preserving its draft where capacity permits. Forced capacity failure attempts SDK closure. Fixture absence checks scan the entire document body, including overlay content outside the lab root.
- Two additional vault regressions written. No tests or CI executed. Static review cannot establish browser timing, native physical IME, durability, or production authorization. Stop repair loop here unless a concrete defect is reported; accumulated validation requires explicit maintainer authorization. No merge/deploy.

## G5.11 — Automated validation evidence
Run 47881474809 on 66ab2a9 (workflow comment only, same code as 8ccf2a2): 713/713 unit, 98/98 emulator, all seven jobs succeeded, including both browser SDK/persistence scenarios and visual smoke. No skipped/cancelled tests, no retry. This records automated evidence, not approval of formal G3/G4/G5 gates; physical IME and production authorization remain unproven. Return to deferred CI for further isolated development.
