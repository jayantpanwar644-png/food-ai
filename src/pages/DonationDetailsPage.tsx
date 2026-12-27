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
import { useAuth } from "@/context/AuthContext";
import {
  extractErrorMessage,
  formatDateTime,
  formatTimeRemaining,
  resolveMediaUrl,
} from "@/lib/utils";
import { donationsApi, requestsApi } from "@/services/api";
import type { Donation } from "@/types";

export const DonationDetailsPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [donation, setDonation] = useState<Donation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    donationsApi
      .get(Number(id))
      .then(setDonation)
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [id]);

  const handleRequest = async () => {
    if (!donation) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await requestsApi.create({
        donation_id: donation.id,
        requested_quantity_kg: donation.remaining_quantity_kg,
        message: `Requesting pickup from ${user?.ngo_profile?.organization_name || user?.full_name}`,
      });
      setMsg("Food pickup request sent to the donor!");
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
                      <Badge variant={donation.is_safe_for_donation ? "success" : "danger"}>
                        {donation.is_safe_for_donation ? "Safety Verified" : "Ineligible"}
                      </Badge>
                      <Badge variant="accent">{donation.status.replace("_", " ")}</Badge>
                    </div>
                    <h2 className="mt-2 font-display text-3xl font-bold text-[#F5F5F0]">
                      {donation.food_name}
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm text-stone-400">{donation.food_description}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {user?.role === "ngo" && donation.status === "available" && (
                      <Button variant="primary" loading={busy} onClick={handleRequest}>
                        Request This Donation
                      </Button>
                    )}
                    <Link to={`/tracking/${donation.id}`}>
                      <Button variant="secondary">
                        <Truck className="h-4 w-4 text-[#F26B27]" /> Tracking Timeline
                      </Button>
                    </Link>
                    {user?.role === "donor" && user.id === donation.donor_id && donation.status === "available" && (
                      <Button variant="danger" loading={busy} onClick={handleDelete}>
                        <Trash2 className="h-4 w-4" /> Delete
                      </Button>
                    )}
                  </div>
                </div>

                {donation.images.length > 0 && (
                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {donation.images.map((img) => (
                      <img
                        key={img.id}
                        src={resolveMediaUrl(img.file_url)}
                        alt={donation.food_name}
                        className="h-40 w-full rounded-xl border border-white/10 object-cover"
                      />
                    ))}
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
                      points={[
                        {
                          id: donation.id,
                          lat: donation.latitude,
                          lng: donation.longitude,
                          title: donation.food_name,
                          subtitle: donation.complete_address,
                          type: "donor",
                        },
                      ]}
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
