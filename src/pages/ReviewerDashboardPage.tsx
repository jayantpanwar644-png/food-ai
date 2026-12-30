import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Select, Textarea } from "@/components/ui/Input";
import {
  StructuredOrganizationInfo,
  VerificationHistoryTimeline,
} from "@/components/verification/VerificationHistoryTimeline";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { allocationsApi, platformReviewsApi } from "@/services/api";
import type {
  AllocationEligibilityResult,
  AllocationEligibilityReview,
  AllocationEligibilityReviewDetails,
  CapabilityVerification,
  FoodSafetyAssessment,
  FoodSafetyOutcome,
  FoodSafetyReviewDetails,
  FoodSafetyRule,
  VerificationReviewQueueItem,
} from "@/types";

export const ReviewerDashboardPage: React.FC = () => {
  const [checkingRole, setCheckingRole] = useState(true);
  const [isReviewer, setIsReviewer] = useState(false);
  const [activeTab, setActiveTab] = useState<"verifications" | "food_safety" | "eligibility">("verifications");

  // Organization Verifications state
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [items, setItems] = useState<VerificationReviewQueueItem[]>([]);
  const [historyByItemId, setHistoryByItemId] = useState<Record<string, CapabilityVerification[]>>({});
  const [historyErrByItemId, setHistoryErrByItemId] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Food Safety Reviews state
  const [loadingSafety, setLoadingSafety] = useState(false);
  const [safetyQueue, setSafetyQueue] = useState<FoodSafetyAssessment[]>([]);
  const [safetyDetails, setSafetyDetails] = useState<Record<string, FoodSafetyReviewDetails>>({});
  const [safetyRules, setSafetyRules] = useState<FoodSafetyRule[]>([]);
  const [safetyReasons, setSafetyReasons] = useState<Record<string, string>>({});
  const [safetyRuleIds, setSafetyRuleIds] = useState<Record<string, string>>({});
  const [confirmedHazards, setConfirmedHazards] = useState<Record<string, boolean>>({});
  const [submittingSafetyId, setSubmittingSafetyId] = useState<string | null>(null);

  // Allocation Eligibility Reviews state
  const [loadingEligibility, setLoadingEligibility] = useState(false);
  const [eligibilityQueue, setEligibilityQueue] = useState<AllocationEligibilityResult[]>([]);
  const [eligibilityDetails, setEligibilityDetails] = useState<Record<string, AllocationEligibilityReviewDetails>>({});
  const [eligibilityHistory, setEligibilityHistory] = useState<Record<string, AllocationEligibilityReview[]>>({});
  const [eligibilityReasons, setEligibilityReasons] = useState<Record<string, string>>({});
  const [submittingEligId, setSubmittingEligId] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    setError("");
    try {
      const queue = await platformReviewsApi.listOrganizationVerifications(50);
      setItems(queue);

      const historyEntries = await Promise.all(
        queue.map(async (item) => {
          try {
            const hist = await platformReviewsApi.getOrganizationVerificationHistory(
              item.organization_id,
              item.capability
            );
            return { id: item.id, hist, err: "" };
          } catch (err) {
            return { id: item.id, hist: [] as CapabilityVerification[], err: extractErrorMessage(err) };
          }
        })
      );

      const nextHist: Record<string, CapabilityVerification[]> = {};
      const nextErr: Record<string, string> = {};
      for (const entry of historyEntries) {
        nextHist[entry.id] = entry.hist;
        if (entry.err) nextErr[entry.id] = entry.err;
      }
      setHistoryByItemId(nextHist);
      setHistoryErrByItemId(nextErr);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  const loadSafetyQueue = useCallback(async () => {
    setLoadingSafety(true);
    setError("");
    try {
      const [queue, rules] = await Promise.all([
        platformReviewsApi.listFoodSafetyQueue(50),
        platformReviewsApi.listFoodSafetyRules(),
      ]);
      setSafetyQueue(queue);
      setSafetyRules(rules);

      const detailEntries = await Promise.all(
        queue.map(async (a) => {
          try {
            const det = await platformReviewsApi.getFoodSafetyDetails(a.donation_id);
            return { id: a.donation_id, det };
          } catch {
            return { id: a.donation_id, det: null };
          }
        })
      );
      const nextDetails: Record<string, FoodSafetyReviewDetails> = {};
      for (const entry of detailEntries) {
        if (entry.det) nextDetails[entry.id] = entry.det;
      }
      setSafetyDetails(nextDetails);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoadingSafety(false);
    }
  }, []);

  const loadEligibilityQueue = useCallback(async () => {
    setLoadingEligibility(true);
    setError("");
    try {
      const rows = await allocationsApi.listEligibility({ limit: 50 });
      const reviewable = rows.filter((r) => r.result_status === "review_required");
      setEligibilityQueue(reviewable);

      const extras = await Promise.all(
        reviewable.map(async (item) => {
          const [det, hist] = await Promise.all([
            platformReviewsApi.getEligibilityDetails(item.id).catch(() => null),
            platformReviewsApi.getEligibilityHistory(item.id).catch(() => [] as AllocationEligibilityReview[]),
          ]);
          return { id: item.id, det, hist };
        })
      );
      const nextDet: Record<string, AllocationEligibilityReviewDetails> = {};
      const nextHist: Record<string, AllocationEligibilityReview[]> = {};
      for (const e of extras) {
        if (e.det) nextDet[e.id] = e.det;
        nextHist[e.id] = e.hist;
      }
      setEligibilityDetails(nextDet);
      setEligibilityHistory(nextHist);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoadingEligibility(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setCheckingRole(true);
      setError("");
      try {
        const res = await platformReviewsApi.me();
        if (!active) return;
        setIsReviewer(Boolean(res.is_reviewer));
        if (res.is_reviewer) {
          await Promise.all([loadQueue(), loadSafetyQueue(), loadEligibilityQueue()]);
        }
      } catch (err) {
        if (!active) return;
        setIsReviewer(false);
        setError(extractErrorMessage(err));
      } finally {
        if (active) setCheckingRole(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadQueue, loadSafetyQueue, loadEligibilityQueue]);

  const handleDecision = async (
    item: VerificationReviewQueueItem,
    decision: "approved" | "rejected" | "needs_info"
  ) => {
    const reason = (reasons[item.id] || "").trim();
    if (!reason) {
      setError("Please enter a decision reason before approving, rejecting, or requesting info.");
      return;
    }

    setSubmittingId(item.id);
    setError("");
    setFeedback("");
    try {
      await platformReviewsApi.decideOrganizationVerification(item.id, {
        status: decision,
        decision_reason: reason,
      });
      setFeedback(
        `${item.organization_name} (${item.capability}) marked as ${decision.replace("_", " ")}.`
      );
      setReasons((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await loadQueue();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSafetyDecision = async (
    assessment: FoodSafetyAssessment,
    outcome: FoodSafetyOutcome
  ) => {
    const donationId = assessment.donation_id;
    const reason = (safetyReasons[donationId] || "").trim();
    const isHazard = Boolean(confirmedHazards[donationId]);
    const selectedRuleId = (safetyRuleIds[donationId] || "").trim() || safetyRules[0]?.id || null;

    if (!reason) {
      setError("Please enter a decision reason before submitting a food-safety decision.");
      return;
    }
    if (isHazard && outcome !== "rejected") {
      setError("Confirmed genuine hazards cannot be passed or waived; select Reject instead.");
      return;
    }
    if (outcome === "passed" && !selectedRuleId) {
      setError("Passing a safety assessment requires an active approved food-safety rule.");
      return;
    }
    if (
      (outcome === "passed" || outcome === "rejected") &&
      !window.confirm(
        `Confirm food-safety decision "${outcome}"? This assessment decision will be permanently recorded.`
      )
    ) {
      return;
    }

    setSubmittingSafetyId(donationId);
    setError("");
    setFeedback("");
    try {
      const result = await platformReviewsApi.decideFoodSafety(donationId, {
        outcome,
        rule_id: outcome === "passed" ? selectedRuleId : null,
        evidence: {
          reviewer_decision: outcome,
          reviewed_assessment_id: assessment.id,
          confirmed_hazard: isHazard,
        },
        reason_codes: assessment.reason_codes?.length
          ? assessment.reason_codes
          : [`reviewer_${outcome}`],
        decision_reason: reason,
        confirmed_hazard: isHazard,
      });
      setFeedback(
        `Food-safety assessment for donation ${donationId} recorded as "${result.outcome}".`
      );
      setSafetyReasons((prev) => {
        const next = { ...prev };
        delete next[donationId];
        return next;
      });
      await loadSafetyQueue();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmittingSafetyId(null);
    }
  };

  return (
    <AppLayout title="Platform Safety Review">
      <div className="mx-auto max-w-4xl space-y-6">
        {checkingRole ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-stone-400">
              Checking platform reviewer authorization...
            </CardContent>
          </Card>
        ) : !isReviewer ? (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[#F5F5F0]">
                    Platform Reviewer Access Required
                  </h2>
                  <p className="text-xs text-stone-400">
                    Only active accounts in the protected platform safety reviewer registry can view or decide verifications and safety assessments.
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {error ? (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  {error}
                </div>
              ) : (
                <p className="text-sm text-stone-300">
                  Your current account does not hold active platform reviewer privileges. Organization owners cannot self-approve their own verifications.
                </p>
              )}
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#F26B27]/30 bg-[#F26B27]/15 text-[#F26B27]">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#F5F5F0]">
                        Platform Safety Reviewer Console
                      </h2>
                      <p className="text-xs text-stone-400">
                        Independent review of organization capability verifications and food-safety assessments.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      void (activeTab === "verifications"
                        ? loadQueue()
                        : activeTab === "food_safety"
                        ? loadSafetyQueue()
                        : loadEligibilityQueue())
                    }
                    disabled={
                      loadingQueue ||
                      loadingSafety ||
                      loadingEligibility ||
                      submittingId !== null ||
                      submittingSafetyId !== null ||
                      submittingEligId !== null
                    }
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${loadingQueue || loadingSafety || loadingEligibility ? "animate-spin" : ""}`}
                    />
                    Refresh Queue
                  </Button>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-4">
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === "verifications" ? "primary" : "secondary"}
                    onClick={() => setActiveTab("verifications")}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Organization Verifications ({items.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === "food_safety" ? "primary" : "secondary"}
                    onClick={() => setActiveTab("food_safety")}
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Food Safety Reviews ({safetyQueue.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === "eligibility" ? "primary" : "secondary"}
                    onClick={() => setActiveTab("eligibility")}
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Eligibility Reviews ({eligibilityQueue.filter((e) => e.review_status === "pending").length})
                  </Button>
                </div>
              </CardHeader>
            </Card>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {feedback && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            {activeTab === "verifications" ? (
              loadingQueue ? (
                <Card>
                  <CardContent className="py-12 text-center text-sm text-stone-400">
                    Loading pending organization verifications...
                  </CardContent>
                </Card>
              ) : items.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <p className="text-sm font-medium text-[#F5F5F0]">No pending verifications</p>
                    <p className="mt-1 text-xs text-stone-400">
                      All submitted organization capability verifications have been reviewed.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-6">
                  {items.map((item) => {
                    const busy = submittingId === item.id;
                    const history = historyByItemId[item.id] || [];
                    const historyErr = historyErrByItemId[item.id] || "";

                    return (
                      <Card key={item.id}>
                        <CardContent className="space-y-5 pt-6">
                          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-4">
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F26B27]">
                                Current Verification Status
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                <h3 className="font-display text-base font-bold text-[#F5F5F0]">
                                  {item.organization_name}
                                </h3>
                                <Badge variant="accent">
                                  {item.capability === "donor"
                                    ? "Donor Capability"
                                    : "Recipient Capability"}
                                </Badge>
                                <Badge variant="warning">Submitted</Badge>
                              </div>
                              <p className="mt-1 text-xs text-stone-300">
                                Latest submission: {formatDateTime(item.submitted_at)}
                              </p>
                            </div>
                          </div>

                          <StructuredOrganizationInfo
                            organizationName={item.organization_name}
                            capability={item.capability}
                            organizationType={item.organization_type}
                            focusArea={item.focus_area}
                            fssaiLicense={item.fssai_license}
                            registrationNumber={item.registration_number}
                            city={item.city}
                            latestSubmissionNote={item.submission_note}
                            latestSubmittedAt={item.submitted_at}
                          />

                          <VerificationHistoryTimeline records={history} error={historyErr} />

                          <div className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-4">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
                              Reviewer Decision
                            </p>
                            <div className="space-y-2">
                              <label className="block text-xs font-medium text-stone-300">
                                Decision Reason (required)
                              </label>
                              <Textarea
                                rows={2}
                                placeholder="Record the verification check basis, approval rationale, or missing evidence..."
                                value={reasons[item.id] || ""}
                                onChange={(e) =>
                                  setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                                }
                                disabled={busy}
                              />
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                              <Button
                                type="button"
                                onClick={() => void handleDecision(item, "approved")}
                                disabled={busy}
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                {busy ? "Submitting..." : "Approve"}
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => void handleDecision(item, "needs_info")}
                                disabled={busy}
                              >
                                Request Info
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                onClick={() => void handleDecision(item, "rejected")}
                                disabled={busy}
                              >
                                <XCircle className="h-4 w-4" />
                                Reject
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )
            ) : activeTab === "food_safety" ? (
              loadingSafety ? (
                <Card>
                  <CardContent className="py-12 text-center text-sm text-stone-400">
                    Loading pending food-safety assessments...
                  </CardContent>
                </Card>
              ) : safetyQueue.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-sm font-medium text-[#F5F5F0]">
                    No pending food-safety reviews
                  </p>
                  <p className="mt-1 text-xs text-stone-400">
                    All submitted food-safety assessments have been reviewed.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-6">
                {safetyQueue.map((assessment) => {
                  const donId = assessment.donation_id;
                  const det = safetyDetails[donId]?.donation;
                  const busy = submittingSafetyId === donId;
                  const isHazard = Boolean(confirmedHazards[donId]);
                  const evidenceEntries = Object.entries(assessment.evidence || {});

                  return (
                    <Card key={assessment.id}>
                      <CardContent className="space-y-5 pt-6">
                        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-4">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F26B27]">
                              Pending Food-Safety Assessment
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-base font-bold text-[#F5F5F0]">
                                {det?.food_name || `Donation ${donId}`}
                              </h3>
                              {det?.food_category && <Badge variant="accent">{det.food_category}</Badge>}
                              <Badge variant="warning">{assessment.outcome.replace("_", " ")}</Badge>
                            </div>
                            <p className="mt-1 text-xs text-stone-300">
                              Submitted {formatDateTime(assessment.assessed_at)} • Method:{" "}
                              {assessment.assessment_method}
                            </p>
                          </div>
                        </div>

                        {det && (
                          <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs sm:grid-cols-2">
                            <div>
                              <p className="text-[11px] text-stone-500">Donor Organization ID</p>
                              <p className="mt-0.5 font-mono text-[#F5F5F0]">{det.donor_organization_id}</p>
                            </div>
                            <div>
                              <p className="text-[11px] text-stone-500">Quantity &amp; Mode</p>
                              <p className="mt-0.5 text-[#F5F5F0]">
                                {det.available_quantity_kg} kg ({det.allocation_mode})
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-stone-500">Preparation Date &amp; Time</p>
                              <p className="mt-0.5 text-[#F5F5F0]">
                                {det.preparation_date} {det.preparation_time}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-stone-500">Expiry &amp; Safe Deadline</p>
                              <p className="mt-0.5 text-[#F5F5F0]">
                                {det.expiry_date} • {formatDateTime(det.safe_consumption_deadline)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-stone-500">Food &amp; Storage Condition</p>
                              <p className="mt-0.5 capitalize text-[#F5F5F0]">
                                {det.food_condition.replace("_", " ")} /{" "}
                                {det.storage_condition.replace("_", " ")}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-stone-500">Pickup Locality</p>
                              <p className="mt-0.5 text-[#F5F5F0]">{det.pickup_location}</p>
                            </div>
                          </div>
                        )}

                        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs">
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
                            Submitted Safety Evidence
                          </p>
                          {evidenceEntries.length === 0 ? (
                            <p className="text-stone-400">No evidence fields provided.</p>
                          ) : (
                            <div className="space-y-2">
                              {evidenceEntries.map(([k, v]) => (
                                <div key={k} className="rounded-lg border border-white/5 bg-black/20 p-2.5">
                                  <p className="text-[11px] text-stone-400">{k.replace(/_/g, " ")}</p>
                                  <p className="mt-0.5 text-stone-200 whitespace-pre-wrap break-words">
                                    {typeof v === "string" ? v : JSON.stringify(v)}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-4">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
                            Food-Safety Reviewer Decision
                          </p>

                          {safetyRules.length === 0 ? (
                            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                              No active approved `food_safety_rules` exist in the database. Passing an assessment (`passed`) is blocked by backend validation until an active rule is configured.
                            </div>
                          ) : (
                            <div>
                              <label className="mb-1 block text-xs font-medium text-stone-300">
                                Applicable Safety Rule (required for Passed)
                              </label>
                              <Select
                                value={safetyRuleIds[donId] || safetyRules[0]?.id || ""}
                                onChange={(e) =>
                                  setSafetyRuleIds((prev) => ({ ...prev, [donId]: e.target.value }))
                                }
                                disabled={busy}
                              >
                                {safetyRules.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.version} {r.food_category ? `(${r.food_category})` : "(All categories)"}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          )}

                          <label className="flex items-center gap-2 text-xs text-rose-200">
                            <input
                              type="checkbox"
                              checked={isHazard}
                              onChange={(e) =>
                                setConfirmedHazards((prev) => ({
                                  ...prev,
                                  [donId]: e.target.checked,
                                }))
                              }
                              disabled={busy}
                            />
                            Confirmed genuine food-safety hazard (cannot be waived or passed)
                          </label>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-stone-300">
                              Decision Reason (required)
                            </label>
                            <Textarea
                              rows={2}
                              placeholder="Document safety inspection findings, rule compliance, or hazard reason..."
                              value={safetyReasons[donId] || ""}
                              onChange={(e) =>
                                setSafetyReasons((prev) => ({ ...prev, [donId]: e.target.value }))
                              }
                              disabled={busy}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            <Button
                              type="button"
                              onClick={() => void handleSafetyDecision(assessment, "passed")}
                              disabled={busy || isHazard || safetyRules.length === 0}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {busy ? "Submitting..." : "Pass"}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => void handleSafetyDecision(assessment, "human_review")}
                              disabled={busy || isHazard}
                            >
                              Keep in Human Review
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => void handleSafetyDecision(assessment, "rejected")}
                              disabled={busy}
                            >
                              <XCircle className="h-4 w-4" />
                              Reject
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
              )
            ) : loadingEligibility ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-stone-400">
                  Loading allocation eligibility reviews...
                </CardContent>
              </Card>
            ) : eligibilityQueue.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-sm font-medium text-[#F5F5F0]">
                    No allocation eligibility snapshots awaiting review
                  </p>
                  <p className="mt-1 text-xs text-stone-400">
                    When an NGO checks eligibility for a published donation, snapshots appear here for logistics review.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-6">
                {eligibilityQueue.map((item) => {
                  const busy = submittingEligId === item.id;
                  const det = eligibilityDetails[item.id];
                  const hist = eligibilityHistory[item.id] || [];
                  const canDecide = !item.is_stale && item.allocation_status === "unallocated";

                  const submitElig = async (decision: "approved" | "rejected" | "needs_info") => {
                    const reason = (eligibilityReasons[item.id] || "").trim();
                    if (!reason) {
                      setError("Please enter a decision reason before submitting an eligibility decision.");
                      return;
                    }
                    setSubmittingEligId(item.id);
                    setError("");
                    setFeedback("");
                    try {
                      await platformReviewsApi.decideEligibility(item.id, {
                        decision,
                        suitability_evidence: {
                          reviewed_distance_km: item.straight_line_distance_km ?? null,
                          route_provider: item.route_provider ?? "straight_line_postgis",
                          decision,
                        },
                        decision_reason: reason,
                      });
                      setFeedback(
                        `Eligibility for ${item.candidate_organization_name} (${item.food_name}) marked as ${decision.replace("_", " ")}.`
                      );
                      setEligibilityReasons((prev) => {
                        const next = { ...prev };
                        delete next[item.id];
                        return next;
                      });
                      await loadEligibilityQueue();
                    } catch (err) {
                      setError(extractErrorMessage(err));
                    } finally {
                      setSubmittingEligId(null);
                    }
                  };

                  return (
                    <Card key={item.id}>
                      <CardContent className="space-y-4 pt-6">
                        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-4">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F26B27]">
                              Allocation Eligibility Review
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-base font-bold text-[#F5F5F0]">
                                {item.food_name} ({item.donation_code})
                              </h3>
                              <Badge variant="accent">{item.candidate_organization_name}</Badge>
                              <Badge
                                variant={
                                  item.is_stale
                                    ? "danger"
                                    : item.review_status === "approved"
                                    ? "success"
                                    : item.review_status === "rejected"
                                    ? "danger"
                                    : "warning"
                                }
                              >
                                {item.is_stale ? "Stale / Expired" : item.review_status.replace("_", " ")}
                              </Badge>
                            </div>
                            <p className="mt-1 text-xs text-stone-300">
                              Evaluated {formatDateTime(item.evaluated_at)} • Remaining {item.remaining_quantity_kg} kg ({item.allocation_mode})
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs sm:grid-cols-2">
                          <div>
                            <p className="text-[11px] text-stone-500">Straight-line Distance</p>
                            <p className="mt-0.5 text-[#F5F5F0]">
                              {item.straight_line_distance_km != null ? `${item.straight_line_distance_km} km` : "Not available"}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-stone-500">Reason Codes</p>
                            <p className="mt-0.5 text-[#F5F5F0]">
                              {item.reason_codes?.length ? item.reason_codes.join(", ") : "None"}
                            </p>
                          </div>
                          {det && (
                            <div className="sm:col-span-2">
                              <p className="text-[11px] text-stone-500">Reviewer Coordinates Snapshot</p>
                              <p className="mt-0.5 font-mono text-[11px] text-stone-300">
                                Donor ({det.donation_latitude ?? "?"}, {det.donation_longitude ?? "?"}) &rarr; NGO ({det.recipient_latitude ?? "?"}, {det.recipient_longitude ?? "?"})
                              </p>
                            </div>
                          )}
                        </div>

                        {hist.length > 0 && (
                          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
                              Review History ({hist.length})
                            </p>
                            {hist.map((h) => (
                              <div key={h.id} className="rounded-lg border border-white/5 bg-black/25 p-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <Badge
                                    variant={
                                      h.decision === "approved"
                                        ? "success"
                                        : h.decision === "rejected"
                                        ? "danger"
                                        : "warning"
                                    }
                                  >
                                    {h.decision.replace("_", " ")}
                                  </Badge>
                                  <span className="text-[11px] text-stone-400">{formatDateTime(h.decided_at)}</span>
                                </div>
                                <p className="mt-1 text-stone-200">{h.decision_reason}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {canDecide ? (
                          <div className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-4">
                            <Textarea
                              rows={2}
                              placeholder="Record logistics suitability findings and decision reason..."
                              value={eligibilityReasons[item.id] || ""}
                              onChange={(e) =>
                                setEligibilityReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              disabled={busy}
                            />
                            <div className="flex flex-wrap gap-2.5">
                              <Button type="button" onClick={() => void submitElig("approved")} disabled={busy}>
                                <CheckCircle2 className="h-4 w-4" />
                                {busy ? "Submitting..." : "Approve Eligibility"}
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => void submitElig("needs_info")}
                                disabled={busy}
                              >
                                Request Info
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                onClick={() => void submitElig("rejected")}
                                disabled={busy}
                              >
                                <XCircle className="h-4 w-4" />
                                Reject
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-stone-400">
                            Decision controls disabled ({item.is_stale ? "snapshot is stale/expired" : `allocation is ${item.allocation_status}`}).
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
};
