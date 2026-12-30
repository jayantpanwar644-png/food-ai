import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bell,
  ClipboardList,
  MapPin,
  Package,
  Sparkles,
  Truck,
  Users,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DonationsOverviewMap } from "@/components/maps/DonationsOverviewMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { useAuth } from "@/context/AuthContext";
import { extractErrorMessage, formatTimeRemaining, getMatchBadgeStyle } from "@/lib/utils";
import { allocationsApi, dashboardApi, donationsApi, matchesApi, requestsApi, requirementsApi } from "@/services/api";
import type { Allocation, Donation, DonationRequest, FoodRequirement, MatchResult, NGODashboardData } from "@/types";

export const NGODashboardPage: React.FC = () => {
  const { user, activeOrganization } = useAuth();
  const [stats, setStats] = useState<NGODashboardData | null>(null);
  const [nearbyDonations, setNearbyDonations] = useState<Donation[]>([]);
  const [requirements, setRequirements] = useState<FoodRequirement[]>([]);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [requestQuantities, setRequestQuantities] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    try {
      const [dons, reqs, matchList, reqList, allocs] = await Promise.all([
        donationsApi.list({ status: "available" }),
        requirementsApi.list(),
        matchesApi.list(),
        requestsApi.list(),
        allocationsApi.list().catch(() => [] as Allocation[]),
      ]);
      setStats(dashboardApi.computeNgoStats(dons, reqs, reqList, allocs));
      setNearbyDonations(dons);
      setRequirements(reqs);
      setMatches(matchList);
      setRequests(reqList);
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCheckEligibility = async (donation: Donation) => {
    if (!activeOrganization) {
      setErrMsg("No active NGO organization selected.");
      return;
    }
    setRequestingId(donation.id);
    setMsg("");
    setErrMsg("");
    try {
      const res = await allocationsApi.checkEligibility({
        donation_id: donation.id,
        candidate_organization_id: activeOrganization.id,
      });
      setMsg(`Eligibility snapshot created (${res.id}) — status: ${res.result_status}.`);
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setRequestingId(null);
    }
  };

  const handleRequestDonation = async (donation: Donation) => {
    const isExclusive = donation.allocation_mode === "exclusive";
    const rawQty = isExclusive
      ? donation.remaining_quantity_kg
      : Number(requestQuantities[donation.id] ?? donation.remaining_quantity_kg);

    if (!Number.isFinite(rawQty) || rawQty <= 0) {
      setErrMsg("Please enter a positive quantity in kg.");
      return;
    }
    if (rawQty > donation.remaining_quantity_kg) {
      setErrMsg(
        `Requested quantity (${rawQty} kg) cannot exceed remaining available quantity (${donation.remaining_quantity_kg} kg).`
      );
      return;
    }

    setRequestingId(donation.id);
    setMsg("");
    setErrMsg("");
    try {
      await requestsApi.create({
        donation_id: donation.id,
        requested_quantity_kg: rawQty,
        message: `Pickup request (${rawQty} kg) from ${user?.ngo_profile?.organization_name || user?.full_name}`,
      });
      setMsg(`Request sent for ${rawQty} kg of ${donation.food_name}!`);
      await loadAll();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setRequestingId(null);
    }
  };

  const mapPoints = [
    ...(user?.ngo_profile?.latitude && user?.ngo_profile?.longitude
      ? [
          {
            id: `ngo-${user.id}`,
            lat: user.ngo_profile.latitude,
            lng: user.ngo_profile.longitude,
            title: user.ngo_profile.organization_name,
            subtitle: "Your NGO Hub",
            type: "ngo" as const,
          },
        ]
      : []),
    ...nearbyDonations
      .filter((d) => d.latitude != null && d.longitude != null)
      .map((d) => ({
        id: d.id,
        lat: d.latitude as number,
        lng: d.longitude as number,
        title: `${d.food_name} (${d.available_quantity_kg} kg)`,
        subtitle: `${d.donor_summary?.organization_name || "Donor"} • ${d.pickup_location}`,
        type: "donor" as const,
      })),
  ];

  return (
    <AppLayout title="NGO Dashboard">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#121512] via-[#101410] to-[#1B4332]/40 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
              Community Food Distribution
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              Discover Fresh Surplus Nearby
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Post your food requirements and review transparent AI match recommendations.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/ngo/requirements">
              <Button variant="primary" size="lg">
                <ClipboardList className="h-4 w-4" />
                Post Food Requirement
              </Button>
            </Link>
            <Link to="/matches">
              <Button variant="secondary" size="lg">
                <Sparkles className="h-4 w-4 text-[#F26B27]" />
                AI Matches ({matches.length})
              </Button>
            </Link>
          </div>
        </div>

        {msg && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
            {errMsg}
          </div>
        )}

        {loading || !stats ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: "Total Food Received", val: `${stats.total_food_received_kg} kg`, icon: Package, sub: "Confirmed deliveries" },
              { label: "People Helped", val: stats.people_helped.toLocaleString(), icon: Users, sub: "Meals served via rescues" },
              { label: "Available Nearby Donations", val: stats.available_nearby_donations, icon: MapPin, sub: "Within your service radius" },
              { label: "Active Food Requests", val: stats.active_food_requests, icon: ClipboardList, sub: "Open requirements" },
              { label: "AI Recommended Matches", val: stats.successful_matches, icon: Sparkles, sub: "Ready to request" },
              { label: "Pending Requests", val: stats.pending_requests, icon: Bell, sub: `${stats.unread_notifications} unread notifications` },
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

        {/* Map + Top AI Matches */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                Interactive Surplus Map (OpenStreetMap)
              </h3>
              <p className="text-xs text-stone-400">
                Green pins show verified donor pickup spots; orange pin shows your NGO location.
              </p>
            </CardHeader>
            <CardContent>
              <DonationsOverviewMap points={mapPoints} height="320px" />
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Top AI Recommendations</h3>
              <Link to="/matches" className="text-xs font-semibold text-[#F26B27] hover:underline">
                See all
              </Link>
            </CardHeader>
            <CardContent>
              {matches.length === 0 ? (
                <EmptyState
                  icon={<Sparkles className="h-6 w-6" />}
                  title="No AI matches yet"
                  description="Post a food requirement to trigger automatic compatibility scoring."
                  action={
                    <Link to="/ngo/requirements">
                      <Button size="sm">Create Requirement</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="space-y-3">
                  {matches.slice(0, 4).map((m) => {
                    const badge = getMatchBadgeStyle(m.overall_score);
                    return (
                      <div key={m.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#F5F5F0]">
                            {m.donation?.food_name || `Donation #${m.donation_id}`}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.bg} ${badge.text} ${badge.border}`}
                          >
                            {m.overall_score.toFixed(0)}%
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-stone-400">
                          {m.donation?.available_quantity_kg} kg • {m.distance_km} km away •{" "}
                          {m.remaining_safe_hours.toFixed(1)}h safe window
                        </p>
                        <Link to="/matches" className="mt-2 inline-block text-xs font-semibold text-[#F26B27] hover:underline">
                          Inspect Breakdown &rarr;
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Available Nearby Donations */}
        <Card>
          <CardHeader>
            <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
              Available Safe Surplus Donations
            </h3>
          </CardHeader>
          <CardContent>
            {nearbyDonations.length === 0 ? (
              <EmptyState
                icon={<Package className="h-6 w-6" />}
                title="No safe surplus donations available right now"
                description="Check back soon or post a food requirement so we alert you immediately when new food arrives."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {nearbyDonations.map((d) => (
                  <div key={d.id} className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div>
                      <div className="flex items-center justify-between">
                        <Badge>{d.food_category}</Badge>
                        {d.distance_km !== null && d.distance_km !== undefined && (
                          <span className="text-xs font-semibold text-emerald-400">{d.distance_km} km away</span>
                        )}
                      </div>
                      <h4 className="mt-2 font-display text-lg font-semibold text-[#F5F5F0]">{d.food_name}</h4>
                      <p className="mt-1 text-xs text-stone-400 line-clamp-2">{d.food_description}</p>
                      <div className="mt-3 space-y-1 text-xs text-stone-400">
                        <p>Quantity: <strong className="text-[#F5F5F0]">{d.remaining_quantity_kg} kg</strong> (~{d.estimated_people_served} people)</p>
                        <p>Donor: <strong className="text-[#F5F5F0]">{d.donor_summary?.organization_name}</strong></p>
                        <p>Safety Window: <strong className="text-[#F26B27]">{formatTimeRemaining(d.safe_consumption_deadline)}</strong></p>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label className="text-stone-400">Request Qty (kg):</label>
                        {d.allocation_mode === "exclusive" ? (
                          <span className="font-semibold text-amber-300">
                            {d.remaining_quantity_kg} kg (Exclusive)
                          </span>
                        ) : (
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            max={d.remaining_quantity_kg}
                            value={requestQuantities[d.id] ?? String(d.remaining_quantity_kg)}
                            onChange={(e) =>
                              setRequestQuantities((prev) => ({
                                ...prev,
                                [d.id]: e.target.value,
                              }))
                            }
                            className="h-8 w-24 rounded-lg border border-white/15 bg-white/[0.04] px-2 text-right text-xs text-[#F5F5F0]"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link to={`/donations/${d.id}`} className="flex-1">
                          <Button size="sm" variant="outline" className="w-full">Details</Button>
                        </Link>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="flex-1"
                          loading={requestingId === d.id}
                          onClick={() => handleCheckEligibility(d)}
                        >
                          Check Eligibility
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          className="flex-1"
                          loading={requestingId === d.id}
                          onClick={() => handleRequestDonation(d)}
                        >
                          Request Food
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Active Pickups & Requirements Summary */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Active Pickup Schedules</h3>
              <Link to="/tracking" className="text-xs font-semibold text-[#F26B27] hover:underline">
                All tracking
              </Link>
            </CardHeader>
            <CardContent>
              {requests.filter((r) => r.status === "accepted").length === 0 ? (
                <p className="text-sm text-stone-400">No confirmed pickups scheduled yet.</p>
              ) : (
                <div className="space-y-3">
                  {requests
                    .filter((r) => r.status === "accepted")
                    .map((r) => (
                      <div key={r.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                        <div>
                          <p className="font-semibold text-[#F5F5F0]">{r.food_name}</p>
                          <p className="text-xs text-stone-400">
                            {r.donor_organization} • {r.pickup_location}
                          </p>
                        </div>
                        <Link to="/tracking">
                          <Button size="sm" variant="secondary">
                            <Truck className="h-3.5 w-3.5" /> Track
                          </Button>
                        </Link>
                      </div>
                    ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Your Food Requirements</h3>
              <Link to="/ngo/requirements" className="text-xs font-semibold text-[#F26B27] hover:underline">
                Manage
              </Link>
            </CardHeader>
            <CardContent>
              {requirements.length === 0 ? (
                <p className="text-sm text-stone-400">No requirements posted yet.</p>
              ) : (
                <div className="space-y-3">
                  {requirements.slice(0, 4).map((req) => (
                    <div key={req.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                      <div>
                        <p className="font-semibold text-[#F5F5F0]">{req.required_food_name}</p>
                        <p className="text-xs text-stone-400">
                          {req.food_category} • {req.required_quantity_kg} kg • Max {req.max_distance_km} km
                        </p>
                      </div>
                      <Badge variant={req.status === "fulfilled" ? "success" : "default"}>{req.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {stats && stats.monthly_trends.length > 0 && (
          <Card>
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Food Received Analytics</h3>
            </CardHeader>
            <CardContent className="h-56">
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
                  <Bar dataKey="quantity_kg" name="Food Received (kg)" fill="#F26B27" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
};
