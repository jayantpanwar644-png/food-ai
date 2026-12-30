import type { CapabilityVerification } from "@/types";

export type TimelineEventType =
  | "submitted"
  | "resubmitted"
  | "needs_info"
  | "approved"
  | "rejected"
  | "withdrawn";

export interface VerificationTimelineEvent {
  id: string;
  verificationId: string;
  eventType: TimelineEventType;
  label: string;
  timestamp: string;
  actorLabel: string;
  actorId: string | null;
  note: string | null;
  cycleNumber: number;
}

const DECISION_LABELS: Record<string, string> = {
  approved: "Approved",
  rejected: "Rejected",
  needs_info: "Needs More Info",
  withdrawn: "Withdrawn",
};

/**
 * Convert stored capability verification rows into reverse-chronological
 * timeline events without fabricating missing timestamps or actors.
 */
export function buildVerificationTimelineEvents(
  records: CapabilityVerification[]
): VerificationTimelineEvent[] {
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }

  const chronological = [...records].sort((a, b) => {
    const tA = new Date(a.submitted_at).getTime();
    const tB = new Date(b.submitted_at).getTime();
    if (tA !== tB) return tA - tB;
    return a.id.localeCompare(b.id);
  });

  const events: VerificationTimelineEvent[] = [];

  chronological.forEach((rec, index) => {
    const cycleNumber = index + 1;
    const isResubmission = index > 0;

    events.push({
      id: `${rec.id}-submit`,
      verificationId: rec.id,
      eventType: isResubmission ? "resubmitted" : "submitted",
      label: isResubmission ? "Resubmitted" : "Submitted",
      timestamp: rec.submitted_at,
      actorLabel: "Submitted by user",
      actorId: rec.submitted_by_user_id || null,
      note: rec.submission_note || null,
      cycleNumber,
    });

    if (rec.status !== "submitted") {
      const eventType = (
        ["approved", "rejected", "needs_info", "withdrawn"].includes(rec.status)
          ? rec.status
          : "needs_info"
      ) as TimelineEventType;

      events.push({
        id: `${rec.id}-decision`,
        verificationId: rec.id,
        eventType,
        label: DECISION_LABELS[rec.status] || rec.status,
        timestamp: rec.decided_at || rec.submitted_at,
        actorLabel: rec.reviewer_user_id ? "Reviewed by platform reviewer" : "Reviewer",
        actorId: rec.reviewer_user_id || null,
        note: rec.decision_reason || null,
        cycleNumber,
      });
    }
  });

  return events.reverse();
}
