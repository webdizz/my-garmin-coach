GC-57 left the You screen with a read-only Goal and Training slots, neither editable.

Decision: keep Goal and make it manageable; drop Training slots.

Plan

1. You screen: remove the Training slots section; drop `slots` from `YouState` and `getYouState`.
2. Goal form on the You screen: event + date only (no target field). Save replaces the active goal; Clear removes it.
3. API: `setGoal` already exists; add `clearGoal` action to `POST /api/you` and `youProfileRepo.clearGoal()`.
4. Leave the `training_slot` table and repo methods alone (no migration).

Acceptance criteria

- No "Training slots" heading on the You screen.
- With no goal, the form shows "No goal set." and Save creates one.
- With a goal, it is shown and prefilled; Save replaces it, Clear leaves none.
- Tests cover repo clearGoal, state, and the body; `npm run verify` passes.

Open question: target is still in the DB, the `setGoal` repo input and the Plan screen, but the form will not set it.
