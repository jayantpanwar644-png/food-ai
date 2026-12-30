import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bell,
  Check,
  Clock,
  PackageCheck,
  PlusCircle,
  Scale,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { extractErrorMessage, formatDateTime, formatTimeRemaining } from "@/lib/utils";
import { allocationsApi, dashboardApi, donationsApi, requestsApi } from "@/services/api";
import type {
  Allocation,
  AllocationEligibilityResult,
  Donation,
  DonationRequest,
  DonorDashboardData,
} from "@/types";

const CHART_COLORS = ["#F26B27", "#10B981", "#34D399", "#FB923C", "#2D6A4F", "#6EE7B7"];

export const DonorDashboardPage: React.FC = () => {
  const [stats, setStats] = useState<DonorDashboardData | null>(null);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [eligibilityResults, setEligibilityResults] = useState<AllocationEligibilityResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [dons, reqs, allocs, eligs] = await Promise.all([
        donationsApi.list(),
        requestsApi.list(),
        allocationsApi.list().catch(() => [] as Allocation[]),
        allocationsApi.listEligibility().catch(() => [] as AllocationEligibilityResult[]),
      ]);
      setStats(dashboardApi.computeDonorStats(dons, reqs, allocs));
      setDonations(dons);
      setRequests(reqs);
      setAllocations(allocs);
      setEligibilityResults(eligs);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRequestAction = async (
    reqId: string,
    action: "accept" | "reject",
    eligibilityResultId?: string
  ) => {
    if (busyId) return;
    setBusyId(reqId);
    setActionMsg("");
    setErrorMsg("");
    try {
      if (action === "accept") {
        await requestsApi.accept(reqId, { eligibility_result_id: eligibilityResultId });
        setActionMsg("Request accepted! Allocation reserved — confirm it to start live tracking.");
      } else {
        await requestsApi.reject(reqId, { notes: "Declined by donor." });
        setActionMsg("Request declined.");
      }
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishDonation = async (donationId: string) => {
    setBusyId(donationId);
    setActionMsg("");
    setErrorMsg("");
    try {
      await donationsApi.publish(donationId);
      setActionMsg("Donation published and visible to verified NGOs.");
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmAllocation = async (allocationId: string) => {
    if (busyId) return;
    setBusyId(allocationId);
    setActionMsg("");
    setErrorMsg("");
    try {
      await allocationsApi.confirm(allocationId);
      setActionMsg("Allocation confirmed! Live tracking is now active.");
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleReleaseAllocation = async (allocation: Allocation) => {
    if (busyId) return;
    const reason = window.prompt(
      `Release ${allocation.quantity_kg} kg allocation?\n\nConsequence: This will cancel this pickup reservation, mark the allocation as released in audit history, and return ${allocation.quantity_kg} kg back to the donation's remaining quantity.\n\nEnter a release reason (required):`
    );
    if (reason === null) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setErrorMsg("A release reason is required to release an allocation.");
      return;
    }
    setBusyId(allocation.id);
    setActionMsg("");
    setErrorMsg("");
    try {
      await allocationsApi.release(allocation.id, trimmed);
      setActionMsg(
        `Allocation released. ${allocation.quantity_kg} kg returned to the donation's remaining quantity.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppLayout title="Donor Dashboard">
      <div className="space-y-6">
        {/* Top Action Banner */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#121512] via-[#101410] to-[#1B4332]/40 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              Surplus Rescue Operations
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              Turn Kitchen Surplus into Community Meals
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Publish surplus food with safety deadlines and let our AI match nearby NGOs.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/donate">
              <Button variant="primary" size="lg">
                <PlusCircle className="h-4 w-4" />
                Quick Donate Food
              </Button>
            </Link>
            <Link to="/matches">
              <Button variant="secondary" size="lg">
                <Sparkles className="h-4 w-4 text-[#F26B27]" />
                View AI Matches
              </Button>
            </Link>
          </div>
        </div>

        {actionMsg && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
            {actionMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
            {errorMsg}
          </div>
        )}

        {/* KPI Grid */}
        {loading || !stats ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Total Food Donated", val: `${stats.total_food_donated_kg} kg`, icon: Scale, sub: "All listed surplus" },
              { label: "Food Saved from Wastage", val: `${stats.food_saved_from_wastage_kg} kg`, icon: PackageCheck, sub: "Accepted & delivered" },
              { label: "Total People Fed", val: stats.total_people_fed.toLocaleString(), icon: Users, sub: "Estimated beneficiaries" },
              { label: "Active Donations", val: stats.active_donations, icon: Clock, sub: `${stats.completed_donations} completed` },
              { label: "Successful AI Matches", val: stats.successful_matches, icon: Sparkles, sub: "Eligible NGO matches" },
              { label: "Pending Requests", val: stats.pending_requests, icon: Bell, sub: "Awaiting your decision" },
              { label: "Completed Donations", val: stats.completed_donations, icon: Check, sub: "Full lifecycle closed" },
              { label: "Unread Alerts", val: stats.unread_notifications, icon: Bell, sub: "Check notifications tab" },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <Card key={kpi.label}>
                  <CardContent className="pt-5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        {kpi.label}
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#F26B27]/15 text-[#F26B27]">
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <p className="mt-2 font-display text-2xl font-bold text-[#F5F5F0]">{kpi.val}</p>
                    <p className="mt-0.5 text-xs text-stone-400">{kpi.sub}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Analytics Charts */}
        {stats && (stats.monthly_trends.length > 0 || stats.category_breakdown.length > 0) && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                  Donation Volume & People Fed
                </h3>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.monthly_trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#a8a29e" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#a8a29e" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#101210",
                        borderColor: "rgba(255,255,255,0.15)",
                        borderRadius: "12px",
                        color: "#F5F5F0",
                      }}
                    />
                    <Bar dataKey="quantity_kg" name="Quantity (kg)" fill="#10B981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="people_fed" name="People Fed" fill="#F26B27" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                  Donations by Food Category
                </h3>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.category_breakdown}
                      dataKey="quantity_kg"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      outerRadius={85}
                      label={({ category }) => category}
                    >
                      {stats.category_breakdown.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#101210",
                        borderColor: "rgba(255,255,255,0.15)",
                        borderRadius: "12px",
                        color: "#F5F5F0",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Incoming NGO Requests */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Incoming NGO Requests</h3>
              <p className="text-xs text-stone-400">
                Accepting one request automatically locks the donation to prevent double-booking.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            {requests.length === 0 ? (
              <EmptyState
                icon={<Bell className="h-6 w-6" />}
                title="No NGO requests yet"
                description="Once NGOs request your listed surplus food, they will appear here for confirmation."
              />
            ) : (
              <div className="space-y-3">
                {requests.map((req) => {
                  const matchedElig = eligibilityResults.find(
                    (e) =>
                      e.donation_id === req.donation_id &&
                      e.candidate_organization_id === (req.requesting_organization_id || req.ngo_id)
                  );
                  const isApproved =
                    matchedElig &&
                    matchedElig.review_status === "approved" &&
                    !matchedElig.is_stale &&
                    matchedElig.allocation_status === "unallocated";

                  let unavailabilityReason = "";
                  if (!matchedElig) {
                    unavailabilityReason =
                      "No logistics eligibility snapshot exists yet. Ask the NGO to run Check Eligibility first.";
                  } else if (matchedElig.is_stale) {
                    unavailabilityReason =
                      "Eligibility snapshot is expired or stale due to donation updates; a new snapshot is required.";
                  } else if (matchedElig.allocation_status !== "unallocated") {
                    unavailabilityReason = `Already allocated (${matchedElig.allocation_status}).`;
                  } else if (matchedElig.review_status === "pending") {
                    unavailabilityReason = "Awaiting platform reviewer logistics eligibility approval.";
                  } else if (matchedElig.review_status === "rejected" || matchedElig.review_status === "ineligible") {
                    unavailabilityReason =
                      matchedElig.review_decision_reason || "Logistics eligibility was rejected or marked ineligible.";
                  } else if (matchedElig.review_status === "needs_info") {
                    unavailabilityReason =
                      matchedElig.review_decision_reason || "Platform reviewer requested additional logistics info.";
                  }

                  return (
                    <div
                      key={req.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#F5F5F0]">{req.food_name || `Donation #${req.donation_id}`}</span>
                          <Badge
                            variant={
                              req.status === "accepted"
                                ? "success"
                                : req.status === "pending"
                                ? "warning"
                                : "neutral"
                            }
                          >
                            {req.status}
                          </Badge>
                          {matchedElig && (
                            <Badge
                              variant={
                                matchedElig.is_stale
                                  ? "danger"
                                  : matchedElig.review_status === "approved"
                                  ? "success"
                                  : matchedElig.review_status === "rejected" ||
                                    matchedElig.review_status === "ineligible"
                                  ? "danger"
                                  : "warning"
                              }
                            >
                              {matchedElig.is_stale
                                ? "Eligibility Expired/Stale"
                                : `Eligibility: ${matchedElig.review_status.replace("_", " ")}`}
                            </Badge>
                          )}
                          {req.match_score && (
                            <Badge variant="accent">{req.match_score.toFixed(0)}% AI Match</Badge>
                          )}
                        </div>
                        <p className="text-xs text-stone-400">
                          NGO: <strong className="text-[#F5F5F0]">{req.ngo_organization || matchedElig?.candidate_organization_name}</strong> • Requested{" "}
                          <strong className="text-[#F5F5F0]">{req.requested_quantity_kg} kg</strong> • Created {formatDateTime(req.created_at)}
                        </p>
                        {req.message && <p className="text-xs italic text-stone-400">&ldquo;{req.message}&rdquo;</p>}
                        {req.status === "pending" && unavailabilityReason && (
                          <p className="text-xs text-amber-300/90">{unavailabilityReason}</p>
                        )}
                        {matchedElig?.review_decision_reason && matchedElig.review_status === "approved" && (
                          <p className="text-xs text-emerald-300/90">
                            Reviewer note: {matchedElig.review_decision_reason}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {req.status === "pending" && (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              loading={busyId === req.id}
                              disabled={busyId !== null || !isApproved}
                              onClick={() =>
                                handleRequestAction(req.id, "accept", matchedElig?.id)
                              }
                            >
                              <Check className="h-3.5 w-3.5" /> Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={busyId === req.id}
                              disabled={busyId !== null}
                              onClick={() => handleRequestAction(req.id, "reject")}
                            >
                              <X className="h-3.5 w-3.5" /> Decline
                            </Button>
                          </>
                        )}
                        {req.status === "accepted" && (
                          <>
                            {allocations
                              .filter((a) => a.request_id === req.id && a.status === "reserved")
                              .map((a) => (
                                <Button
                                  key={a.id}
                                  size="sm"
                                  variant="primary"
                                  loading={busyId === a.id}
                                  disabled={busyId !== null}
                                  onClick={() => handleConfirmAllocation(a.id)}
                                >
                                  <Check className="h-3.5 w-3.5" /> Confirm Allocation
                                </Button>
                              ))}
                            {allocations
                              .filter(
                                (a) =>
                                  a.request_id === req.id &&
                                  ["reserved", "confirmed"].includes(a.status)
                              )
                              .map((a) => (
                                <Button
                                  key={`rel-${a.id}`}
                                  size="sm"
                                  variant="outline"
                                  loading={busyId === a.id}
                                  disabled={busyId !== null}
                                  onClick={() => handleReleaseAllocation(a)}
                                >
                                  <X className="h-3.5 w-3.5" /> Release
                                </Button>
                              ))}
                            <Link to="/tracking">
                              <Button size="sm" variant="secondary">Track Delivery</Button>
                            </Link>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Donations */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Your Recent Donations</h3>
            <Link to="/donate" className="text-xs font-semibold text-[#F26B27] hover:underline">
              + Add New
            </Link>
          </CardHeader>
          <CardContent>
            {donations.length === 0 ? (
              <EmptyState
                icon={<PlusCircle className="h-6 w-6" />}
                title="No donations created yet"
                description="Publish your first surplus food listing to connect with local NGOs."
                action={
                  <Link to="/donate">
                    <Button>Create First Donation</Button>
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {donations.slice(0, 6).map((d) => (
                  <div key={d.id} className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#F26B27]">{d.donation_code}</span>
                        <Badge
                          variant={
                            d.status === "completed"
                              ? "success"
                              : d.status === "available"
                              ? "default"
                              : d.status === "expired"
                              ? "danger"
                              : "accent"
                          }
                        >
                          {d.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <h4 className="mt-1.5 font-display text-lg font-semibold text-[#F5F5F0]">{d.food_name}</h4>
                      <p className="text-xs text-stone-400">
                        {d.food_category} • {d.available_quantity_kg} kg • Serves ~{d.estimated_people_served}
                      </p>
                      <p className="mt-2 text-xs text-stone-400">
                        Deadline: <span className="font-medium text-[#F5F5F0]">{formatTimeRemaining(d.safe_consumption_deadline)}</span>
                      </p>
                    </div>
                    <div className="mt-4 flex gap-2 border-t border-white/10 pt-3">
                      <Link to={`/donations/${d.id}`} className="flex-1">
                        <Button size="sm" variant="outline" className="w-full">Details</Button>
                      </Link>
                      {(d.status === "draft" || d.status === "pending_review") ? (
                        <Button
                          size="sm"
                          variant="primary"
                          className="flex-1"
                          loading={busyId === d.id}
                          onClick={() => handlePublishDonation(d.id)}
                        >
                          Publish
                        </Button>
                      ) : (
                        <Link to="/tracking" className="flex-1">
                          <Button size="sm" variant="secondary" className="w-full">Track</Button>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};
