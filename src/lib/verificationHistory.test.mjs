import test from "node:test";
import assert from "node:assert/strict";
import { buildVerificationTimelineEvents } from "./verificationHistory.ts";

test("buildVerificationTimelineEvents returns empty array when no records exist", () => {
  assert.deepEqual(buildVerificationTimelineEvents([]), []);
});

test("buildVerificationTimelineEvents preserves multi-cycle history in reverse chronological order", () => {
  const records = [
    {
      id: "ver-2",
      organization_id: "org-1",
      capability: "donor",
      status: "submitted",
      submitted_by_user_id: "user-donor",
      reviewer_user_id: null,
      submission_note: "Updated FSSAI license number and kitchen address.",
      decision_reason: null,
      submitted_at: "2026-12-29T12:00:00Z",
      decided_at: null,
    },
    {
      id: "ver-1",
      organization_id: "org-1",
      capability: "donor",
      status: "needs_info",
      submitted_by_user_id: "user-donor",
      reviewer_user_id: "user-reviewer",
      submission_note: "Initial donor verification submission.",
      decision_reason: "Please provide full FSSAI registration details.",
      submitted_at: "2026-12-29T10:00:00Z",
      decided_at: "2026-12-29T11:00:00Z",
    },
  ];

  const events = buildVerificationTimelineEvents(records);
  assert.equal(events.length, 3);

  assert.equal(events[0].eventType, "resubmitted");
  assert.equal(events[0].label, "Resubmitted");
  assert.equal(events[0].cycleNumber, 2);
  assert.equal(events[0].note, "Updated FSSAI license number and kitchen address.");

  assert.equal(events[1].eventType, "needs_info");
  assert.equal(events[1].label, "Needs More Info");
  assert.equal(events[1].actorId, "user-reviewer");
  assert.equal(events[1].note, "Please provide full FSSAI registration details.");
  assert.equal(events[1].timestamp, "2026-12-29T11:00:00Z");

  assert.equal(events[2].eventType, "submitted");
  assert.equal(events[2].label, "Submitted");
  assert.equal(events[2].cycleNumber, 1);
  assert.equal(events[2].note, "Initial donor verification submission.");
});
