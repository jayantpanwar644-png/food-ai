import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { formatDateTime } from "@/lib/utils";
import {
  buildVerificationTimelineEvents,
  type TimelineEventType,
} from "@/lib/verificationHistory";
import type { CapabilityVerification } from "@/types";

export interface StructuredOrganizationInfoProps {
  organizationName: string;
  capability: "donor" | "recipient";
  organizationType?: string | null;
  focusArea?: string | null;
  fssaiLicense?: string | null;
  registrationNumber?: string | null;
  city?: string | null;
  address?: string | null;
  contactPerson?: string | null;
  contactPhone?: string | null;
  latestSubmissionNote?: string | null;
  latestSubmittedAt?: string | null;
  serviceRadiusKm?: number | null;
  beneficiaryCapacity?: number | null;
}

function displayValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "Not provided";
  const str = String(value).trim();
  return str.length > 0 ? str : "Not provided";
}

export const StructuredOrganizationInfo: React.FC<StructuredOrganizationInfoProps> = ({
  organizationName,
  capability,
  organizationType,
  focusArea,
  fssaiLicense,
  registrationNumber,
  city,
  address,
  contactPerson,
  contactPhone,
  latestSubmissionNote,
  latestSubmittedAt,
  serviceRadiusKm,
  beneficiaryCapacity,
}) => {
  const isDonor = capability === "donor";

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
          Organization Information
        </p>
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">Organization Name</p>
            <p className="mt-0.5 font-medium text-[#F5F5F0] break-words">
              {displayValue(organizationName)}
            </p>
          </div>
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">Verification Capability</p>
            <p className="mt-0.5 font-medium text-[#F5F5F0]">
              {isDonor ? "Donor" : "Recipient / NGO"}
            </p>
          </div>
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">
              {isDonor ? "Organization Type" : "Focus Area"}
            </p>
            <p className="mt-0.5 font-medium text-[#F5F5F0] break-words">
              {displayValue(isDonor ? organizationType : focusArea)}
            </p>
          </div>
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">
              {isDonor ? "FSSAI License / Registration" : "NGO Registration Number"}
            </p>
            <p className="mt-0.5 font-medium text-[#F5F5F0] break-words">
              {displayValue(isDonor ? fssaiLicense : registrationNumber)}
            </p>
          </div>
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">City</p>
            <p className="mt-0.5 font-medium text-[#F5F5F0] break-words">
              {displayValue(city)}
            </p>
          </div>
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">Full Address</p>
            <p className="mt-0.5 font-medium text-[#F5F5F0] whitespace-pre-wrap break-words">
              {displayValue(address)}
            </p>
          </div>
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">Contact Person</p>
            <p className="mt-0.5 font-medium text-[#F5F5F0] break-words">
              {displayValue(contactPerson)}
            </p>
          </div>
          <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
            <p className="text-[11px] text-stone-500">Contact Number</p>
            <p className="mt-0.5 font-medium text-[#F5F5F0] break-words">
              {displayValue(contactPhone)}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
            Latest Submission
          </p>
          {latestSubmittedAt && (
            <span className="text-[11px] text-stone-400">
              Submitted {formatDateTime(latestSubmittedAt)}
            </span>
          )}
        </div>
        <p className="text-xs leading-relaxed text-stone-200 whitespace-pre-wrap break-words">
          {displayValue(latestSubmissionNote)}
        </p>
      </div>

      {!isDonor && (serviceRadiusKm != null || beneficiaryCapacity != null) && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
            Additional Verification Information
          </p>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
              <p className="text-[11px] text-stone-500">Service Radius (km)</p>
              <p className="mt-0.5 font-medium text-[#F5F5F0]">
                {displayValue(serviceRadiusKm)}
              </p>
            </div>
            <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2.5">
              <p className="text-[11px] text-stone-500">Beneficiary Capacity</p>
              <p className="mt-0.5 font-medium text-[#F5F5F0]">
                {displayValue(beneficiaryCapacity)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const EVENT_STYLE: Record<
  TimelineEventType,
  {
    dotClass: string;
    badgeClass: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  submitted: {
    dotClass: "border-sky-400/60 bg-sky-500/20 text-sky-300",
    badgeClass: "border-sky-500/30 bg-sky-500/15 text-sky-300",
    icon: FileText,
  },
  resubmitted: {
    dotClass: "border-indigo-400/60 bg-indigo-500/20 text-indigo-300",
    badgeClass: "border-indigo-500/30 bg-indigo-500/15 text-indigo-300",
    icon: RefreshCw,
  },
  needs_info: {
    dotClass: "border-amber-400/60 bg-amber-500/20 text-amber-300",
    badgeClass: "border-amber-500/30 bg-amber-500/15 text-amber-300",
    icon: AlertTriangle,
  },
  approved: {
    dotClass: "border-emerald-400/60 bg-emerald-500/20 text-emerald-300",
    badgeClass: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
    icon: CheckCircle2,
  },
  rejected: {
    dotClass: "border-rose-400/60 bg-rose-500/20 text-rose-300",
    badgeClass: "border-rose-500/30 bg-rose-500/15 text-rose-300",
    icon: XCircle,
  },
  withdrawn: {
    dotClass: "border-stone-400/60 bg-stone-500/20 text-stone-300",
    badgeClass: "border-stone-500/30 bg-stone-500/15 text-stone-300",
    icon: Clock,
  },
};

export interface VerificationHistoryTimelineProps {
  records: CapabilityVerification[];
  loading?: boolean;
  error?: string;
}

export const VerificationHistoryTimeline: React.FC<VerificationHistoryTimelineProps> = ({
  records,
  loading = false,
  error = "",
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState(false);

  const events = buildVerificationTimelineEvents(records);
  const visibleEvents = showAll ? events : events.slice(0, 6);

  if (loading) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs text-stone-400">
        Loading verification history...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
        {error}
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs text-stone-400">
        No verification history recorded yet.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
          Verification History Timeline
        </p>
        <Badge variant="neutral">{events.length} events</Badge>
      </div>

      <div className="relative space-y-4 pl-6 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-white/15">
        {visibleEvents.map((ev) => {
          const style = EVENT_STYLE[ev.eventType] || EVENT_STYLE.submitted;
          const Icon = style.icon;
          const noteText = ev.note || "";
          const isLong = noteText.length > 200;
          const expanded = Boolean(expandedIds[ev.id]);
          const shownNote =
            isLong && !expanded ? `${noteText.slice(0, 200)}...` : noteText;

          return (
            <div key={ev.id} className="relative">
              <span
                className={`absolute -left-6 top-1 flex h-6 w-6 items-center justify-center rounded-full border ${style.dotClass}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>

              <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 transition-colors hover:border-white/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.badgeClass}`}
                    >
                      {ev.label}
                    </span>
                    <span className="text-[11px] text-stone-500">
                      Cycle #{ev.cycleNumber}
                    </span>
                  </div>
                  <span className="text-[11px] text-stone-400">
                    {formatDateTime(ev.timestamp)}
                  </span>
                </div>

                {ev.actorId && (
                  <p className="mt-1.5 text-[11px] text-stone-400">
                    {ev.actorLabel}:{" "}
                    <span className="font-mono text-stone-300">{ev.actorId}</span>
                  </p>
                )}

                {noteText ? (
                  <div className="mt-2 rounded-lg border border-white/5 bg-white/[0.02] p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                      {ev.eventType === "submitted" || ev.eventType === "resubmitted"
                        ? "Submission Note"
                        : "Reviewer Decision Reason"}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-stone-200 whitespace-pre-wrap break-words">
                      {shownNote}
                    </p>
                    {isLong && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedIds((prev) => ({ ...prev, [ev.id]: !expanded }))
                        }
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#F26B27] hover:underline"
                      >
                        {expanded ? (
                          <>
                            <ChevronUp className="h-3 w-3" /> Show less
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3 w-3" /> Show full text
                          </>
                        )}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] italic text-stone-500">
                    No additional note recorded for this event.
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {events.length > 6 && (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-xs font-medium text-[#F26B27] hover:underline"
          >
            {showAll ? "Show fewer events" : `Load all ${events.length} events`}
          </button>
        </div>
      )}
    </div>
  );
};
