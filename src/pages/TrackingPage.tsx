import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Clock, MapPin, Phone, Truck, UserCheck } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DonationsOverviewMap, MapMarkerPoint } from "@/components/maps/DonationsOverviewMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { FormField, Input, Textarea } from "@/components/ui/Input";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { trackingApi } from "@/services/api";
import type { TrackingRecord } from "@/types";

const STAGES = [
  "Donation Created",
  "Donation Accepted",
  "Pickup Scheduled",
  "Food Collected",
  "Food Delivered",
  "Donation Completed",
] as const;

export const TrackingPage: React.FC = () => {
  const { id } = useParams();
  const [records, setRecords] = useState<TrackingRecord[]>([]);
  const [selected, setSelected] = useState<TrackingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");
  const [msg, setMsg] = useState("");

  const [notes, setNotes] = useState("");
  const [volunteerName, setVolunteerName] = useState("");
  const [volunteerPhone, setVolunteerPhone] = useState("");
  const [updating, setUpdating] = useState(false);

  const loadTracking = useCallback(async () => {
    setLoading(true);
    setErrMsg("");
    try {
      if (id) {
        const rec = await trackingApi.get(id);
        setSelected(rec);
      } else {
        const list = await trackingApi.list();
        setRecords(list);
        if (list.length > 0 && !selected) {
          setSelected(list[0]);
        }
      }
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadTracking();
  }, [loadTracking]);

  const handleAdvanceStatus = async (nextStatus: string) => {
    if (!selected || updating) return;
    if (selected.allocation_status !== "confirmed") {
      setErrMsg("Allocation must be confirmed before advancing pickup and delivery tracking.");
      return;
    }
    setUpdating(true);
    setErrMsg("");
    setMsg("");
    try {
      const updated = await trackingApi.updateStatus(selected.allocation_id || selected.donation_id, {
        next_status: nextStatus,
        notes: notes || undefined,
        volunteer_name: volunteerName || undefined,
        volunteer_phone: volunteerPhone || undefined,
      });
      setSelected(updated);
      setNotes("");
      setMsg(`Tracking status updated to "${nextStatus}".`);
      if (!id) {
        const list = await trackingApi.list();
        setRecords(list);
      }
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  };

  const currentIdx = selected ? STAGES.indexOf(selected.current_status as (typeof STAGES)[number]) : -1;
  const nextStage = currentIdx >= 0 && currentIdx < STAGES.length - 1 ? STAGES[currentIdx + 1] : null;

  const mapPoints: MapMarkerPoint[] = selected
    ? [
        ...(selected.donor_latitude != null && selected.donor_longitude != null
          ? [
              {
                id: `donor-${selected.donation_id}`,
                lat: selected.donor_latitude,
                lng: selected.donor_longitude,
                title: selected.donor_organization || "Donor",
                subtitle: selected.donor_address || "",
                type: "donor" as const,
              },
            ]
          : []),
        ...(selected.ngo_latitude != null && selected.ngo_longitude != null
          ? [
              {
                id: `ngo-${selected.ngo_id}`,
                lat: selected.ngo_latitude,
                lng: selected.ngo_longitude,
                title: selected.ngo_organization || "NGO",
                subtitle: selected.ngo_address || "",
                type: "ngo" as const,
              },
            ]
          : []),
      ]
    : [];

  const routeLine: [[number, number], [number, number]] | undefined =
    selected &&
    selected.donor_latitude != null &&
    selected.donor_longitude != null &&
    selected.ngo_latitude != null &&
    selected.ngo_longitude != null
      ? [
          [selected.donor_latitude, selected.donor_longitude],
          [selected.ngo_latitude, selected.ngo_longitude],
        ]
      : undefined;

  return (
    <AppLayout title="Live Donation Tracking">
      <div className="space-y-6">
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

        {loading ? (
          <Skeleton className="h-96" />
        ) : !selected ? (
          <EmptyState
            icon={<Truck className="h-6 w-6" />}
            title="No tracking records available"
            description="Once a donation is created or accepted by an NGO, its live delivery timeline appears here."
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {!id && records.length > 1 && (
              <Card className="lg:col-span-4">
                <CardHeader>
                  <h2 className="font-display text-lg font-semibold text-[#F5F5F0]">Tracked Donations</h2>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {records.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelected(r)}
                      className={`w-full rounded-xl border p-3 text-left transition-colors ${
                        selected.id === r.id
                          ? "border-[#F26B27] bg-[#F26B27]/15"
                          : "border-white/10 bg-white/[0.03] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-bold text-[#F26B27]">{r.donation_code}</span>
                        <Badge variant={r.current_status === "Donation Completed" ? "success" : "accent"}>
                          {r.current_status}
                        </Badge>
                      </div>
                      <p className="mt-1 font-semibold text-[#F5F5F0]">{r.food_name}</p>
                      <p className="text-xs text-stone-400">{r.quantity_kg} kg</p>
                    </button>
                  ))}
                </CardContent>
              </Card>
            )}

            <div className={!id && records.length > 1 ? "space-y-6 lg:col-span-8" : "space-y-6 lg:col-span-12"}>
              <Card>
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="font-mono text-xs font-bold text-[#F26B27]">{selected.donation_code}</span>
                      <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
                        {selected.food_name || "Allocated Donation"} ({selected.quantity_kg} {selected.unit || "kg"})
                      </h2>
                      <p className="text-xs text-stone-400">
                        {selected.estimated_people_served ? `Serves ~${selected.estimated_people_served} people • ` : ""}
                        Category: {selected.food_category || "Not specified"}
                        {selected.safe_consumption_deadline
                          ? ` • Safe until ${formatDateTime(selected.safe_consumption_deadline)}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selected.allocation_status && (
                        <Badge
                          variant={
                            selected.allocation_status === "confirmed" || selected.allocation_status === "completed"
                              ? "success"
                              : selected.allocation_status === "reserved"
                              ? "warning"
                              : "danger"
                          }
                        >
                          Allocation: {selected.allocation_status}
                        </Badge>
                      )}
                      <Badge variant={selected.current_status === "Donation Completed" ? "success" : "accent"} className="px-3 py-1 text-xs">
                        {selected.current_status}
                      </Badge>
                    </div>
                  </div>

                  {/* 6-Step Visual Progress Timeline */}
                  <div className="mt-8 grid gap-3 sm:grid-cols-6">
                    {STAGES.map((stage, idx) => {
                      const done = idx <= currentIdx;
                      return (
                        <div key={stage} className="relative flex flex-col items-center text-center">
                          <div
                            className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                              done
                                ? "border-[#F26B27] bg-[#F26B27] text-white shadow-[0_0_16px_rgba(242,107,39,0.45)]"
                                : "border-white/15 bg-white/[0.04] text-stone-500"
                            }`}
                          >
                            {done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                          </div>
                          <p className={`mt-2 text-[11px] font-semibold ${done ? "text-[#F5F5F0]" : "text-stone-500"}`}>
                            {stage}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Advance Status Controls */}
                  {nextStage && selected.allocation_status === "confirmed" ? (
                    <div className="mt-8 rounded-2xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-5">
                      <h3 className="font-display text-base font-semibold text-[#F5F5F0]">
                        Update Lifecycle Status
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-300">
                        Next milestone: <strong className="text-[#F26B27]">{nextStage}</strong>
                      </p>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <FormField label="Volunteer / Driver Name (Optional)">
                          <Input
                            value={volunteerName}
                            onChange={(e) => setVolunteerName(e.target.value)}
                            placeholder={selected.volunteer_name || "e.g., Rohan Verma"}
                          />
                        </FormField>
                        <FormField label="Volunteer Contact (Optional)">
                          <Input
                            value={volunteerPhone}
                            onChange={(e) => setVolunteerPhone(e.target.value)}
                            placeholder={selected.volunteer_phone || "+91 9811002233"}
                          />
                        </FormField>
                      </div>
                      <div className="mt-3">
                        <FormField label="Handoff / Update Notes">
                          <Textarea
                            rows={2}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Temperature verified, packed in thermal boxes..."
                          />
                        </FormField>
                      </div>
                      <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200">
                        Proof media attachment is disabled until malware scanning is configured (`scan_status: not_configured`). Tracking transitions proceed without proof attachment.
                      </div>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <Button loading={updating} disabled={updating} onClick={() => handleAdvanceStatus(nextStage)}>
                          Mark as {nextStage}
                        </Button>
                        <Link to={`/donations/${selected.donation_id}`}>
                          <Button variant="outline">View Donation Details</Button>
                        </Link>
                      </div>
                    </div>
                  ) : nextStage && selected.allocation_status === "reserved" ? (
                    <div className="mt-6 rounded-xl border border-amber-500/35 bg-amber-950/40 px-4 py-3 text-xs text-amber-200">
                      This allocation is currently <strong>reserved</strong> and must be confirmed by the donor or recipient organization before pickup and delivery tracking can begin.
                    </div>
                  ) : nextStage && selected.allocation_status && selected.allocation_status !== "confirmed" ? (
                    <div className="mt-6 rounded-xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
                      Tracking transitions are disabled because this allocation is <strong>{selected.allocation_status}</strong>.
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              {/* Parties & Route Map */}
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                      Donor & NGO Coordination
                    </h3>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                      <p className="font-semibold uppercase tracking-wider text-emerald-400">Pickup (Donor)</p>
                      <p className="mt-1 text-sm font-bold text-[#F5F5F0]">{selected.donor_organization}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-stone-400">
                        <MapPin className="h-3.5 w-3.5" /> {selected.donor_address}
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-stone-400">
                        <Phone className="h-3.5 w-3.5" /> {selected.donor_phone}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-4">
                      <p className="font-semibold uppercase tracking-wider text-[#F26B27]">Receiver (NGO)</p>
                      {selected.ngo_organization ? (
                        <>
                          <p className="mt-1 text-sm font-bold text-[#F5F5F0]">{selected.ngo_organization}</p>
                          <p className="mt-1 flex items-center gap-1.5 text-stone-300">
                            <MapPin className="h-3.5 w-3.5" /> {selected.ngo_address || "Address on file"}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-stone-300">
                            <Phone className="h-3.5 w-3.5" /> {selected.ngo_phone}
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-stone-400">Not assigned yet</p>
                      )}
                    </div>

                    {selected.volunteer_name && (
                      <div className="rounded-xl border border-white/15 bg-white/[0.03] p-3.5">
                        <p className="flex items-center gap-1.5 font-semibold text-[#F5F5F0]">
                          <UserCheck className="h-4 w-4 text-emerald-400" /> Assigned Volunteer: {selected.volunteer_name}
                        </p>
                        {selected.volunteer_phone && (
                          <p className="mt-0.5 text-stone-400">{selected.volunteer_phone}</p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Pickup Route Map</h3>
                  </CardHeader>
                  <CardContent>
                    <DonationsOverviewMap points={mapPoints} routeLine={routeLine} height="280px" />
                  </CardContent>
                </Card>
              </div>

              {/* Complete Audit Trail */}
              <Card>
                <CardHeader>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                    Audit Trail & Status History
                  </h3>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {selected.history.map((h) => (
                      <div key={h.id} className="flex items-start gap-3 border-l-2 border-[#F26B27]/50 pl-4">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#F26B27]" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            {h.previous_status && (
                              <span className="text-xs text-stone-400">{h.previous_status} &rarr;</span>
                            )}
                            <span className="text-sm font-semibold text-[#F5F5F0]">{h.status}</span>
                            <span className="text-xs text-stone-400">• {formatDateTime(h.created_at)}</span>
                            {h.changed_by_user_id && (
                              <span className="font-mono text-[11px] text-stone-500">
                                actor {h.changed_by_user_id}
                              </span>
                            )}
                          </div>
                          {h.notes && <p className="mt-0.5 text-xs text-stone-400">{h.notes}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
};
