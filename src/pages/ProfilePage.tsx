import React, { useCallback, useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { LocationPickerMap } from "@/components/maps/LocationPickerMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { FormField, Input, Textarea } from "@/components/ui/Input";
import {
  StructuredOrganizationInfo,
  VerificationHistoryTimeline,
} from "@/components/verification/VerificationHistoryTimeline";
import { useAuth } from "@/context/AuthContext";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { authApi, organizationsApi } from "@/services/api";
import type { CapabilityName, CapabilityVerification, VerificationStatus } from "@/types";

const VERIFICATION_STATUS_META: Record<
  VerificationStatus,
  { label: string; variant: "default" | "success" | "warning" | "danger" | "neutral" | "accent" }
> = {
  unsubmitted: { label: "Not Submitted", variant: "neutral" },
  submitted: { label: "Submitted / Pending Review", variant: "warning" },
  approved: { label: "Approved", variant: "success" },
  rejected: { label: "Rejected", variant: "danger" },
  needs_info: { label: "Needs More Info", variant: "warning" },
  withdrawn: { label: "Withdrawn", variant: "neutral" },
};

export const ProfilePage: React.FC = () => {
  const { user, activeOrganization, refreshUser } = useAuth();
  const isDonor = user?.role === "donor";
  const prof = isDonor ? user?.donor_profile : user?.ngo_profile;

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [orgName, setOrgName] = useState(prof?.organization_name || "");
  const [orgType, setOrgType] = useState(user?.donor_profile?.organization_type || "Restaurant");
  const [focusArea, setFocusArea] = useState(user?.ngo_profile?.focus_area || "");
  const [regNumber, setRegNumber] = useState(user?.ngo_profile?.registration_number || "");
  const [fssai, setFssai] = useState(user?.donor_profile?.fssai_license || "");
  const [address, setAddress] = useState(prof?.address || "");
  const [city, setCity] = useState(prof?.city || "");
  const [latitude, setLatitude] = useState(prof?.latitude || 28.6139);
  const [longitude, setLongitude] = useState(prof?.longitude || 77.209);
  const [serviceRadius, setServiceRadius] = useState(String(user?.ngo_profile?.service_radius_km || 25));
  const [capacity, setCapacity] = useState(String(user?.ngo_profile?.beneficiary_capacity || 100));
  const [bio, setBio] = useState(prof?.bio || "");

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const [verifications, setVerifications] = useState<Partial<Record<CapabilityName, CapabilityVerification[]>>>({});
  const [verificationNotes, setVerificationNotes] = useState<Partial<Record<CapabilityName, string>>>({});
  const [verifyingCap, setVerifyingCap] = useState<CapabilityName | null>(null);
  const [verifyMsg, setVerifyMsg] = useState("");
  const [verifyErr, setVerifyErr] = useState("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const submittingCapRef = useRef<CapabilityName | null>(null);

  useEffect(() => {
    if (!user) return;
    const p = user.role === "donor" ? user.donor_profile : user.ngo_profile;
    setFullName(user.full_name || "");
    setPhone(user.phone || "");
    setOrgName(p?.organization_name || "");
    setAddress(p?.address || "");
    setCity(p?.city || "");
    if (p?.latitude != null) setLatitude(p.latitude);
    if (p?.longitude != null) setLongitude(p.longitude);
    if (user.donor_profile) {
      setOrgType(user.donor_profile.organization_type || "Restaurant");
      setFssai(user.donor_profile.fssai_license || "");
    }
    if (user.ngo_profile) {
      setFocusArea(user.ngo_profile.focus_area || "");
      setRegNumber(user.ngo_profile.registration_number || "");
      setServiceRadius(String(user.ngo_profile.service_radius_km || 25));
      setCapacity(String(user.ngo_profile.beneficiary_capacity || 100));
    }
  }, [user]);

  const loadVerifications = useCallback(async () => {
    if (!activeOrganization) {
      setVerifications({});
      return;
    }
    const enabledCaps = activeOrganization.capabilities.filter((c) => c.is_enabled);
    if (enabledCaps.length === 0) {
      setVerifications({});
      return;
    }
    setVerifyLoading(true);
    try {
      const entries = await Promise.all(
        enabledCaps.map(async (cap) => {
          const list = await organizationsApi.getVerifications(activeOrganization.id, cap.capability);
          return [cap.capability, list] as const;
        })
      );
      const next: Partial<Record<CapabilityName, CapabilityVerification[]>> = {};
      for (const [cap, list] of entries) {
        next[cap] = list;
      }
      setVerifications(next);
    } catch (err) {
      setVerifyErr(extractErrorMessage(err, "Failed to load verification history."));
    } finally {
      setVerifyLoading(false);
    }
  }, [activeOrganization]);

  useEffect(() => {
    loadVerifications();
  }, [loadVerifications]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setErrMsg("");
    try {
      await authApi.updateProfile({
        full_name: fullName,
        phone,
        organization_name: orgName,
        organization_type: isDonor ? orgType : undefined,
        focus_area: !isDonor ? focusArea : undefined,
        registration_number: !isDonor ? regNumber || null : undefined,
        fssai_license: isDonor ? fssai || null : undefined,
        address,
        city,
        latitude,
        longitude,
        service_radius_km: !isDonor ? Number(serviceRadius) : undefined,
        beneficiary_capacity: !isDonor ? Number(capacity) : undefined,
        bio,
      });
      await refreshUser();
      setMsg("Profile and organization details updated.");
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitVerification = async (capability: CapabilityName) => {
    if (!activeOrganization) {
      setVerifyErr("No active organization selected.");
      return;
    }
    if (submittingCapRef.current === capability) return;

    const note = (verificationNotes[capability] || "").trim();
    if (!note) {
      setVerifyErr("Please enter a submission note describing your organization details before submitting.");
      return;
    }

    submittingCapRef.current = capability;
    setVerifyingCap(capability);
    setVerifyMsg("");
    setVerifyErr("");
    try {
      await organizationsApi.submitVerification(activeOrganization.id, capability, {
        submission_note: note,
      });
      setVerificationNotes((prev) => ({ ...prev, [capability]: "" }));
      await refreshUser();
      await loadVerifications();
      setVerifyMsg(
        `${capability === "donor" ? "Donor" : "Recipient"} verification submitted. Status is now Pending Review until decided by an authorized platform reviewer.`
      );
    } catch (err) {
      setVerifyErr(extractErrorMessage(err, "Failed to submit organization verification."));
    } finally {
      submittingCapRef.current = null;
      setVerifyingCap(null);
    }
  };

  const enabledCapabilities = activeOrganization?.capabilities.filter((c) => c.is_enabled) || [];

  return (
    <AppLayout title="User & Organization Profile">
      <div className="mx-auto max-w-3xl space-y-6">
        <Card>
          <CardHeader>
            <h2 className="font-display text-xl font-semibold text-[#F5F5F0]">
              {isDonor ? "Food Donor Profile" : "NGO Profile"}
            </h2>
            <p className="text-xs text-stone-400">{user?.email}</p>
          </CardHeader>
          <CardContent>
            {msg && (
              <div className="mb-4 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
                {msg}
              </div>
            )}
            {errMsg && (
              <div className="mb-4 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
                {errMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Full Name">
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </FormField>
                <FormField label="Phone">
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
                </FormField>
                <FormField label="Organization Name">
                  <Input value={orgName} onChange={(e) => setOrgName(e.target.value)} required />
                </FormField>
                {isDonor ? (
                  <FormField label="Organization Type">
                    <Input value={orgType} onChange={(e) => setOrgType(e.target.value)} />
                  </FormField>
                ) : (
                  <FormField label="Focus Area">
                    <Input value={focusArea} onChange={(e) => setFocusArea(e.target.value)} />
                  </FormField>
                )}
              </div>

              {isDonor ? (
                <FormField label="FSSAI License (Optional)">
                  <Input value={fssai} onChange={(e) => setFssai(e.target.value)} />
                </FormField>
              ) : (
                <div className="grid gap-4 sm:grid-cols-3">
                  <FormField label="Registration Number">
                    <Input value={regNumber} onChange={(e) => setRegNumber(e.target.value)} />
                  </FormField>
                  <FormField label="Service Radius (km)">
                    <Input type="number" value={serviceRadius} onChange={(e) => setServiceRadius(e.target.value)} />
                  </FormField>
                  <FormField label="Daily Capacity">
                    <Input type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                  </FormField>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="City">
                  <Input value={city} onChange={(e) => setCity(e.target.value)} />
                </FormField>
                <FormField label="Address">
                  <Input value={address} onChange={(e) => setAddress(e.target.value)} />
                </FormField>
              </div>

              <LocationPickerMap
                latitude={latitude}
                longitude={longitude}
                onChange={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
                height="220px"
              />

              <FormField label="Organization Bio">
                <Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
              </FormField>

              <Button type="submit" loading={saving} size="lg">
                Save Changes
              </Button>
            </form>
          </CardContent>
        </Card>

        {activeOrganization && (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#F26B27]" />
                <h2 className="font-display text-xl font-semibold text-[#F5F5F0]">
                  Organization Verification
                </h2>
              </div>
              <p className="text-xs text-stone-400">
                Verification for <strong className="text-[#F5F5F0]">{activeOrganization.name}</strong>{" "}
                must be approved by an authorized platform reviewer before creating donations or requesting food.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {verifyMsg && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
                  {verifyMsg}
                </div>
              )}
              {verifyErr && (
                <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
                  {verifyErr}
                </div>
              )}

              {verifyLoading && enabledCapabilities.length > 0 && (
                <p className="text-xs text-stone-400">Loading verification status...</p>
              )}

              {enabledCapabilities.map((cap) => {
                const statusMeta = VERIFICATION_STATUS_META[cap.verification_status] || {
                  label: cap.verification_status,
                  variant: "neutral" as const,
                };
                const records = verifications[cap.capability] || [];
                const latest = records[0];
                const canSubmit = ["unsubmitted", "rejected", "needs_info", "withdrawn"].includes(
                  cap.verification_status
                );
                const label = cap.capability === "donor" ? "Donor Capability" : "Recipient Capability";

                return (
                  <div
                    key={cap.capability}
                    className="space-y-4 rounded-xl border border-white/10 bg-white/[0.03] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 p-3.5">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F26B27]">
                          Current Verification Status
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[#F5F5F0]">
                          {activeOrganization.name} — {label}
                        </p>
                        {latest?.submitted_at && (
                          <p className="mt-0.5 text-xs text-stone-400">
                            Latest submission: {formatDateTime(latest.submitted_at)}
                          </p>
                        )}
                      </div>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    </div>

                    <StructuredOrganizationInfo
                      organizationName={activeOrganization.name}
                      capability={cap.capability}
                      organizationType={cap.organization_type}
                      focusArea={cap.focus_area}
                      fssaiLicense={cap.fssai_license}
                      registrationNumber={cap.registration_number}
                      city={activeOrganization.city}
                      address={activeOrganization.address}
                      contactPerson={activeOrganization.contact_person}
                      contactPhone={activeOrganization.contact_phone}
                      latestSubmissionNote={latest?.submission_note}
                      latestSubmittedAt={latest?.submitted_at}
                      serviceRadiusKm={cap.service_radius_km}
                      beneficiaryCapacity={cap.beneficiary_capacity}
                    />

                    <VerificationHistoryTimeline
                      records={records}
                      loading={verifyLoading}
                    />

                    {cap.verification_status === "submitted" && (
                      <p className="text-xs text-amber-300/90">
                        Your verification request is awaiting review by an authorized platform reviewer.
                      </p>
                    )}

                    {canSubmit && (
                      <div className="space-y-3 pt-1">
                        <FormField
                          label="Verification Submission Note"
                          hint={
                            cap.capability === "donor"
                              ? "Describe your organization name, kitchen/outlet type, address, contact details, and FSSAI license if available."
                              : "Describe your NGO registration details, focus area, beneficiary capacity, and service area."
                          }
                        >
                          <Textarea
                            rows={3}
                            maxLength={4000}
                            value={verificationNotes[cap.capability] || ""}
                            onChange={(e) =>
                              setVerificationNotes((prev) => ({
                                ...prev,
                                [cap.capability]: e.target.value,
                              }))
                            }
                            placeholder={
                              cap.capability === "donor"
                                ? "Example: Organization name, type, street address, phone, and FSSAI license details (if applicable)."
                                : "Example: NGO name, registration details, primary focus area, and contact details."
                            }
                          />
                        </FormField>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          loading={verifyingCap === cap.capability}
                          disabled={verifyingCap !== null}
                          onClick={() => handleSubmitVerification(cap.capability)}
                        >
                          Submit {cap.capability === "donor" ? "Donor" : "Recipient"} Verification
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
};
