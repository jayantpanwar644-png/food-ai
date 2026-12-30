import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Clock,
  MapPin,
  Phone,
  ShieldCheck,
  Trash2,
  Truck,
  Utensils,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DonationsOverviewMap } from "@/components/maps/DonationsOverviewMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/EmptyState";
import { FormField, Input, Textarea } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import {
  extractErrorMessage,
  formatDateTime,
  formatTimeRemaining,
  resolveMediaUrl,
} from "@/lib/utils";
import { donationsApi, requestsApi } from "@/services/api";
import type { Donation, FoodSafetyAssessment } from "@/types";

export const DonationDetailsPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [donation, setDonation] = useState<Donation | null>(null);
  const [assessments, setAssessments] = useState<FoodSafetyAssessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const [safetyNotes, setSafetyNotes] = useState("");
  const [temperatureCheck, setTemperatureCheck] = useState("");
  const [packagingCheck, setPackagingCheck] = useState("");
  const [safetySubmitting, setSafetySubmitting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [requestQty, setRequestQty] = useState("");

  const loadDetails = async (donationId: string) => {
    try {
      const [don, hist] = await Promise.all([
        donationsApi.get(donationId),
        donationsApi.getSafetyAssessments(donationId).catch(() => [] as FoodSafetyAssessment[]),
      ]);
      setDonation(don);
      setAssessments(hist);
      setRequestQty(String(don.remaining_quantity_kg));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    void loadDetails(id);
  }, [id]);

  const handleRequest = async () => {
    if (!donation) return;
    const isExclusive = donation.allocation_mode === "exclusive";
    const qty = isExclusive
      ? donation.remaining_quantity_kg
      : Number(requestQty || donation.remaining_quantity_kg);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Requested quantity must be greater than 0 kg.");
      return;
    }
    if (qty > donation.remaining_quantity_kg) {
      setError(
        `Requested quantity (${qty} kg) cannot exceed remaining quantity (${donation.remaining_quantity_kg} kg).`
      );
      return;
    }
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await requestsApi.create({
        donation_id: donation.id,
        requested_quantity_kg: qty,
        message: `Requesting ${qty} kg pickup from ${user?.ngo_profile?.organization_name || user?.full_name}`,
      });
      setMsg(`Food pickup request for ${qty} kg sent to the donor!`);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!donation) return;
    setBusy(true);
    try {
      await donationsApi.remove(donation.id);
      navigate("/donor/dashboard");
    } catch (err) {
      setError(extractErrorMessage(err));
      setBusy(false);
    }
  };

  const handleSubmitSafetyEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!donation) return;
    const notesTrimmed = safetyNotes.trim();
    const tempTrimmed = temperatureCheck.trim();
    const packTrimmed = packagingCheck.trim();
    if (!notesTrimmed && !tempTrimmed && !packTrimmed) {
      setError("Please provide food-safety evidence details before submitting.");
      return;
    }
    setSafetySubmitting(true);
    setError("");
    setMsg("");
    try {
      const evidence: Record<string, unknown> = {};
      if (tempTrimmed) evidence.storage_temperature_check = tempTrimmed;
      if (packTrimmed) evidence.packaging_and_hygiene = packTrimmed;
      if (notesTrimmed) evidence.preparation_and_handling_notes = notesTrimmed;
      await donationsApi.submitSafetyAssessment(donation.id, {
        evidence,
        reason_codes: ["donor_submitted_evidence"],
      });
      setSafetyNotes("");
      setTemperatureCheck("");
      setPackagingCheck("");
      setMsg("Food-safety evidence submitted for platform reviewer assessment.");
      await loadDetails(donation.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSafetySubmitting(false);
    }
  };

  const handlePublish = async () => {
    if (!donation) return;
    setPublishing(true);
    setError("");
    setMsg("");
    try {
      const updated = await donationsApi.publish(donation.id);
      setDonation(updated);
      setMsg("Donation published! Verified NGOs can now discover and request it.");
      await loadDetails(donation.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setPublishing(false);
    }
  };

  const isDonorOwner = Boolean(
    donation &&
      user?.role === "donor" &&
      (user.active_organization_id === donation.donor_organization_id ||
        user.id === donation.donor_id)
  );
  const latestAssessment = assessments[0] || null;
  const safetyPassed = latestAssessment?.outcome === "passed";
  const canPublish =
    isDonorOwner &&
    donation !== null &&
    ["draft", "pending_review"].includes(donation.status) &&
    safetyPassed;

  return (
    <AppLayout title="Donation Details">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          to={user?.role === "ngo" ? "/ngo/dashboard" : "/donor/dashboard"}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F26B27] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
        </Link>

        {loading ? (
          <Skeleton className="h-96" />
        ) : error && !donation ? (
          <div className="rounded-xl border border-red-500/35 bg-red-950/60 p-6 text-sm text-red-300">{error}</div>
        ) : donation ? (
          <>
            {msg && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
                {msg}
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <Card>
              <CardContent className="p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#F26B27]">{donation.donation_code}</span>
                      <Badge>{donation.food_category}</Badge>
                      <Badge variant={["available", "partially_allocated", "allocated", "closed"].includes(donation.status) ? "success" : donation.status === "cancelled" ? "danger" : "warning"}>
                        {["available", "partially_allocated", "allocated", "closed"].includes(donation.status)
                          ? "Safety Verified"
                          : donation.status === "cancelled"
                          ? "Cancelled"
                          : "Pending Safety Review"}
                      </Badge>
                      <Badge variant="accent">{donation.status.replace("_", " ")}</Badge>
                    </div>
                    <h2 className="mt-2 font-display text-3xl font-bold text-[#F5F5F0]">
                      {donation.food_name}
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm text-stone-400">{donation.food_description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {user?.role === "ngo" &&
                      ["available", "partially_allocated"].includes(donation.status) &&
                      donation.remaining_quantity_kg > 0 && (
                        <>
                          {donation.allocation_mode !== "exclusive" && (
                            <Input
                              type="number"
                              step="0.5"
                              min="0.5"
                              max={donation.remaining_quantity_kg}
                              value={requestQty}
                              onChange={(e) => setRequestQty(e.target.value)}
                              className="h-9 w-28"
                              aria-label="Requested quantity in kg"
                            />
                          )}
                          <Button variant="primary" loading={busy} onClick={handleRequest}>
                            Request {donation.allocation_mode === "exclusive" ? `${donation.remaining_quantity_kg} kg (Exclusive)` : "Quantity"}
                          </Button>
                        </>
                      )}
                    <Link to="/tracking">
                      <Button variant="secondary">
                        <Truck className="h-4 w-4 text-[#F26B27]" /> Tracking Timeline
                      </Button>
                    </Link>
                    {user?.role === "donor" &&
                      (user.active_organization_id === donation.donor_organization_id ||
                        user.id === donation.donor_id) &&
                      ["draft", "pending_review", "available"].includes(donation.status) && (
                        <Button variant="danger" loading={busy} onClick={handleDelete}>
                          <Trash2 className="h-4 w-4" /> Cancel Donation
                        </Button>
                      )}
                    {isDonorOwner &&
                      ["draft", "pending_review"].includes(donation.status) && (
                        <Button
                          variant="primary"
                          loading={publishing}
                          disabled={!canPublish}
                          onClick={handlePublish}
                        >
                          <ShieldCheck className="h-4 w-4" /> Publish Donation
                        </Button>
                      )}
                  </div>
                </div>

                {donation.images.length > 0 && (
                  <div className="mt-6 space-y-2">
                    {donation.images.some((img) => img.scan_status !== "clean") && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
                        Uploaded media is stored privately (`scan_status: not_configured`) and remains inaccessible until malware scanning is configured.
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {donation.images
                        .filter((img) => img.scan_status === "clean" && img.file_url)
                        .map((img) => (
                          <img
                            key={img.id}
                            src={resolveMediaUrl(img.file_url)}
                            alt={donation.food_name}
                            className="h-40 w-full rounded-xl border border-white/10 object-cover"
                          />
                        ))}
                    </div>
                  </div>
                )}

                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Quantity & Servings</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F5F5F0]">
                      <Utensils className="h-4 w-4 text-emerald-400" />
                      {donation.available_quantity_kg} kg (~{donation.estimated_people_served} people)
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Safe Consumption Deadline</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F26B27]">
                      <Clock className="h-4 w-4" />
                      {formatTimeRemaining(donation.safe_consumption_deadline)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {formatDateTime(donation.safe_consumption_deadline)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Condition & Storage</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F5F5F0] capitalize">
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                      {donation.food_condition.replace("_", " ")} / {donation.storage_condition.replace("_", " ")}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Donor Contact</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F5F5F0]">
                      <Phone className="h-4 w-4 text-[#F26B27]" />
                      {donation.contact_number}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">{donation.donor_summary?.organization_name}</p>
                  </div>
                </div>

                {donation.safety_notes && (
                  <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
                    <strong>Safety Verification:</strong> {donation.safety_notes}
                  </div>
                )}

                {isDonorOwner && (
                  <div className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26B27]">
                          Food Safety &amp; Publishing
                        </p>
                        <p className="mt-0.5 text-xs text-stone-400">
                          {safetyPassed
                            ? "Food-safety assessment passed. You can now publish this donation."
                            : latestAssessment?.outcome === "human_review"
                            ? "Evidence submitted and awaiting platform reviewer assessment."
                            : latestAssessment?.outcome === "rejected"
                            ? "Latest assessment was rejected. Review feedback below before submitting updated evidence."
                            : "Submit food-safety evidence for platform reviewer assessment before publishing."}
                        </p>
                      </div>
                      <Badge
                        variant={
                          latestAssessment?.outcome === "passed"
                            ? "success"
                            : latestAssessment?.outcome === "rejected"
                            ? "danger"
                            : "warning"
                        }
                      >
                        {latestAssessment
                          ? latestAssessment.outcome.replace("_", " ")
                          : "not submitted"}
                      </Badge>
                    </div>

                    {assessments.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-[#F5F5F0]">Assessment History</p>
                        {assessments.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-xl border border-white/10 bg-black/25 p-3.5 text-xs text-stone-300"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant={
                                    a.outcome === "passed"
                                      ? "success"
                                      : a.outcome === "rejected"
                                      ? "danger"
                                      : "warning"
                                  }
                                >
                                  {a.outcome.replace("_", " ")}
                                </Badge>
                                <span className="text-stone-400">Method: {a.assessment_method}</span>
                                {a.confirmed_hazard && (
                                  <Badge variant="danger">Confirmed Hazard</Badge>
                                )}
                              </div>
                              <span className="text-stone-400">{formatDateTime(a.assessed_at)}</span>
                            </div>
                            <p className="mt-2 text-stone-200 whitespace-pre-wrap break-words">
                              <strong className="text-stone-400">Feedback:</strong> {a.decision_reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {["draft", "pending_review"].includes(donation.status) &&
                      latestAssessment?.outcome !== "human_review" &&
                      !safetyPassed && (
                        <form onSubmit={handleSubmitSafetyEvidence} className="space-y-3 border-t border-white/10 pt-4">
                          <p className="text-xs font-semibold text-[#F5F5F0]">
                            Submit Food-Safety Evidence
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <FormField label="Storage Temperature Check">
                              <Input
                                value={temperatureCheck}
                                onChange={(e) => setTemperatureCheck(e.target.value)}
                                placeholder="e.g., Hot-held at 65°C / Refrigerated at 4°C"
                              />
                            </FormField>
                            <FormField label="Packaging &amp; Hygiene">
                              <Input
                                value={packagingCheck}
                                onChange={(e) => setPackagingCheck(e.target.value)}
                                placeholder="e.g., Food-grade sealed containers, clean prep area"
                              />
                            </FormField>
                          </div>
                          <FormField label="Preparation &amp; Handling Notes">
                            <Textarea
                              rows={2}
                              value={safetyNotes}
                              onChange={(e) => setSafetyNotes(e.target.value)}
                              placeholder="Additional safety details, allergen notes, or handling verification..."
                            />
                          </FormField>
                          <Button type="submit" variant="secondary" loading={safetySubmitting}>
                            <ShieldCheck className="h-4 w-4" /> Submit for Safety Review
                          </Button>
                        </form>
                      )}
                  </div>
                )}

                <div className="mt-6 grid gap-6 lg:grid-cols-12">
                  <div className="space-y-2 lg:col-span-5">
                    <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Pickup Location</h3>
                    <p className="flex items-start gap-2 text-sm text-stone-400">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#F26B27]" />
                      <span>
                        <strong className="text-[#F5F5F0]">{donation.pickup_location}</strong>
                        <br />
                        {donation.complete_address}
                      </span>
                    </p>
                    {donation.additional_instructions && (
                      <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-stone-400">
                        <strong className="text-[#F5F5F0]">Pickup Instructions:</strong> {donation.additional_instructions}
                      </div>
                    )}
                  </div>
                  <div className="lg:col-span-7">
                    <DonationsOverviewMap
                      points={
                        donation.latitude != null && donation.longitude != null
                          ? [
                              {
                                id: donation.id,
                                lat: donation.latitude,
                                lng: donation.longitude,
                                title: donation.food_name,
                                subtitle: donation.complete_address || donation.pickup_location,
                                type: "donor",
                              },
                            ]
                          : []
                      }
                      height="240px"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    </AppLayout>
  );
};
