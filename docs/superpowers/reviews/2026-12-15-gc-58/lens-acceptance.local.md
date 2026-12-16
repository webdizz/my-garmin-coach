```json
[
  {
    "kind": "spec",
    "item": "You screen: remove Training slots section; drop slots from YouState and getYouState",
    "status": "pass",
    "notes": "section removed in src/app/you/you-body.tsx; slots removed from src/you/state.ts interface, query and mapping"
  },
  {
    "kind": "spec",
    "item": "Goal form on You screen: event + date only (no target field); Save replaces active goal; Clear removes it",
    "status": "pass",
    "notes": "GoalForm in src/you/actions.tsx has Event and Date inputs only, sends setGoal / clearGoal; replace semantics rely on existing setGoal"
  },
  {
    "kind": "spec",
    "item": "API: add clearGoal action to POST /api/you and youProfileRepo.clearGoal()",
    "status": "pass",
    "notes": "case 'clearGoal' in src/app/api/you/route.ts; clearGoal in src/db/repos/you-profile.ts deactivates active goals"
  },
  {
    "kind": "spec",
    "item": "Leave training_slot table and repo methods alone (no migration)",
    "status": "pass",
    "notes": "no schema, migration or slot repo changes in diff"
  },
  {
    "kind": "story-ac",
    "item": "No \"Training slots\" heading on the You screen",
    "status": "pass",
    "notes": "you-body.test.tsx asserts heading absent and removed from heading list"
  },
  {
    "kind": "story-ac",
    "item": "With no goal, the form shows \"No goal set.\" and Save creates one",
    "status": "pass",
    "notes": "GoalForm renders 'No goal set.' and submits setGoal; body test covers the text"
  },
  {
    "kind": "story-ac",
    "item": "With a goal, it is shown and prefilled; Save replaces it, Clear leaves none",
    "status": "pass",
    "notes": "GoalForm prefills state from current and shows Clear; repo test 'clearGoal leaves no active goal'; display covered in you-body.test.tsx"
  },
  {
    "kind": "story-ac",
    "item": "Tests cover repo clearGoal, state, and the body",
    "status": "pass",
    "notes": "you-profile.test.ts, state.test.ts, you-body.test.tsx updated"
  },
  {
    "kind": "story-ac",
    "item": "npm run verify passes",
    "status": "pending-stage-7",
    "notes": "execution evidence (lint, typecheck, coverage, mutation, knip) owned by Stage 7"
  }
]
```

- None.
