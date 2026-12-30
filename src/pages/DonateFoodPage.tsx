import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ImagePlus, ShieldCheck, X } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { LocationPickerMap } from "@/components/maps/LocationPickerMap";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { extractErrorMessage } from "@/lib/utils";
import { donationsApi } from "@/services/api";
import { Donation, FOOD_CATEGORIES, FoodCategory, FoodCondition, StorageCondition } from "@/types";

export const DonateFoodPage: React.FC = () => {
  const { user } = useAuth();
  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultDeadline = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 16);

  const [foodName, setFoodName] = useState("");
  const [foodCategory, setFoodCategory] = useState<FoodCategory>("Vegetarian");
  const [foodDescription, setFoodDescription] = useState("");
  const [quantityKg, setQuantityKg] = useState("25");
  const [prepDate, setPrepDate] = useState(todayStr);
  const [prepTime, setPrepTime] = useState("12:00");
  const [expiryDate, setExpiryDate] = useState(todayStr);
  const [safeDeadline, setSafeDeadline] = useState(defaultDeadline);
  const [foodCondition, setFoodCondition] = useState<FoodCondition>("freshly_cooked");
  const [storageCondition, setStorageCondition] = useState<StorageCondition>("hot_held");
  const [peopleServed, setPeopleServed] = useState("75");
  const [pickupLocation, setPickupLocation] = useState(user?.donor_profile?.city || "Sonipat");
  const [completeAddress, setCompleteAddress] = useState(user?.donor_profile?.address || "");
  const [latitude, setLatitude] = useState(user?.donor_profile?.latitude || 28.9931);
  const [longitude, setLongitude] = useState(user?.donor_profile?.longitude || 77.0151);
  const [contactNumber, setContactNumber] = useState(user?.donor_profile?.contact_phone || user?.phone || "");
  const [allocationMode, setAllocationMode] = useState<"partial" | "exclusive">("partial");
  const [instructions, setInstructions] = useState("");

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdDonation, setCreatedDonation] = useState<Donation | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    setSelectedFiles(files);
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
  };

  const removeFile = (idx: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
    setPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const donation = await donationsApi.create({
        food_name: foodName,
        food_category: foodCategory,
        food_description: foodDescription,
        available_quantity_kg: Number(quantityKg),
        preparation_date: prepDate,
        preparation_time: prepTime,
        expiry_date: expiryDate,
        safe_consumption_deadline: new Date(safeDeadline).toISOString(),
        food_condition: foodCondition,
        storage_condition: storageCondition,
        estimated_people_served: Number(peopleServed),
        pickup_location: pickupLocation,
        complete_address: completeAddress,
        latitude,
        longitude,
        contact_number: contactNumber,
        allocation_mode: allocationMode,
        additional_instructions: instructions || null,
      });

      if (selectedFiles.length > 0) {
        const uploaded = await donationsApi.uploadImages(donation.id, selectedFiles);
        donation.images = uploaded;
      }

      setCreatedDonation(donation);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to create food donation. Check food safety fields."));
    } finally {
      setSubmitting(false);
    }
  };

  if (createdDonation) {
    return (
      <AppLayout title={createdDonation.status === "available" ? "Donation Published" : "Donation Draft Saved"}>
        <Card className="mx-auto max-w-2xl">
          <CardContent className="p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-950/60 text-emerald-400">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              {createdDonation.status === "available"
                ? "Safety Verified & Live"
                : "Next Step: Submit Food-Safety Evidence & Publish"}
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold text-[#F5F5F0]">
              {createdDonation.status === "available" ? "Donation Published!" : "Donation Draft Saved"}
            </h2>
            <p className="mt-2 text-sm text-stone-400">
              Unique Donation ID:{" "}
              <span className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 font-mono font-bold text-[#F26B27]">
                {createdDonation.donation_code || createdDonation.id}
              </span>
            </p>
            <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left text-xs text-stone-400">
              <p><strong className="text-[#F5F5F0]">Food:</strong> {createdDonation.food_name} ({createdDonation.food_category})</p>
              <p className="mt-1"><strong className="text-[#F5F5F0]">Quantity:</strong> {createdDonation.available_quantity_kg} kg (~{createdDonation.estimated_people_served} people)</p>
              <p className="mt-1"><strong className="text-[#F5F5F0]">Allocation Mode:</strong> {createdDonation.allocation_mode === "exclusive" ? "Exclusive (single NGO)" : "Partial (multiple NGOs)"}</p>
              <p className="mt-1"><strong className="text-[#F5F5F0]">Status:</strong> {createdDonation.status}</p>
              <p className="mt-2 text-amber-300/90">
                This donation is saved as a draft and is not visible to NGOs until food-safety evidence is submitted, passed by a platform reviewer, and published.
              </p>
              {createdDonation.images && createdDonation.images.length > 0 && (
                <p className="mt-1 text-amber-400">
                  <strong className="text-amber-300">Images ({createdDonation.images.length}):</strong> Stored privately (`scan_status: not_configured`). Image viewing and proof use remain disabled until malware scanning is configured.
                </p>
              )}
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to={`/donations/${createdDonation.id}`}>
                <Button variant="primary">Submit Safety Evidence &amp; Publish</Button>
              </Link>
              <Link to="/donor/dashboard">
                <Button variant="secondary">Back to Dashboard</Button>
              </Link>
              <Button
                variant="outline"
                onClick={() => {
                  setCreatedDonation(null);
                  setFoodName("");
                  setFoodDescription("");
                  setSelectedFiles([]);
                  setPreviews([]);
                }}
              >
                Donate Another Item
              </Button>
            </div>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Donate Surplus Food">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-4 text-xs text-emerald-200">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          <div>
            <p className="font-semibold">Automated Food Safety Screening Active</p>
            <p className="mt-0.5 text-emerald-300/80">
              FoodBridge AI validates expiry dates, storage conditions, and safe consumption windows before making donations eligible for NGO matching.
            </p>
          </div>
        </div>

        <Card>
          <CardContent className="p-6 sm:p-8">
            {error && (
              <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-xs font-medium text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Food Name">
                  <Input
                    required
                    value={foodName}
                    onChange={(e) => setFoodName(e.target.value)}
                    placeholder="e.g., Vegetable Curry & Jeera Rice"
                  />
                </FormField>

                <FormField label="Food Category">
                  <Select value={foodCategory} onChange={(e) => setFoodCategory(e.target.value as FoodCategory)}>
                    {FOOD_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <FormField label="Food Description">
                <Textarea
                  rows={3}
                  required
                  value={foodDescription}
                  onChange={(e) => setFoodDescription(e.target.value)}
                  placeholder="Describe ingredients, allergens, packaging (e.g., packed in sealed stainless gastronorm trays)..."
                />
              </FormField>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField label="Available Quantity (KG)">
                  <Input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    value={quantityKg}
                    onChange={(e) => setQuantityKg(e.target.value)}
                  />
                </FormField>
                <FormField label="Est. People Served">
                  <Input
                    type="number"
                    min="1"
                    required
                    value={peopleServed}
                    onChange={(e) => setPeopleServed(e.target.value)}
                  />
                </FormField>
                <FormField label="Food Condition">
                  <Select value={foodCondition} onChange={(e) => setFoodCondition(e.target.value as FoodCondition)}>
                    <option value="freshly_cooked">Freshly Cooked</option>
                    <option value="refrigerated">Refrigerated</option>
                    <option value="packaged_sealed">Packaged & Sealed</option>
                    <option value="room_temp_safe">Room Temp (Safe)</option>
                    <option value="unsafe">Unsafe</option>
                    <option value="spoiled">Spoiled</option>
                  </Select>
                </FormField>
                <FormField label="Storage Condition">
                  <Select value={storageCondition} onChange={(e) => setStorageCondition(e.target.value as StorageCondition)}>
                    <option value="hot_held">Hot Held (&gt;60°C)</option>
                    <option value="refrigerated">Refrigerated (&lt;5°C)</option>
                    <option value="ambient_clean">Clean Ambient</option>
                    <option value="improper">Improper</option>
                  </Select>
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField label="Preparation Date">
                  <Input type="date" required value={prepDate} onChange={(e) => setPrepDate(e.target.value)} />
                </FormField>
                <FormField label="Preparation Time">
                  <Input type="time" required value={prepTime} onChange={(e) => setPrepTime(e.target.value)} />
                </FormField>
                <FormField label="Expiry Date">
                  <Input type="date" required value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
                </FormField>
                <FormField label="Safe Consumption Deadline">
                  <Input
                    type="datetime-local"
                    required
                    value={safeDeadline}
                    onChange={(e) => setSafeDeadline(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Pickup Location (City / Locality)">
                  <Input
                    required
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    placeholder="Sonipat, Sector 14"
                  />
                </FormField>
                <FormField label="Contact Number">
                  <Input
                    required
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="+91 9876543210"
                  />
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Allocation Mode">
                  <Select
                    value={allocationMode}
                    onChange={(e) => setAllocationMode(e.target.value as "partial" | "exclusive")}
                  >
                    <option value="partial">Partial Allocation (allow multiple NGOs)</option>
                    <option value="exclusive">Exclusive Allocation (single NGO only)</option>
                  </Select>
                </FormField>
                <FormField label="Complete Pickup Address">
                  <Input
                    required
                    value={completeAddress}
                    onChange={(e) => setCompleteAddress(e.target.value)}
                    placeholder="Full building, floor, loading dock or gate instructions"
                  />
                </FormField>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Pickup Location Map (Used for Real Haversine Distance Matching)
                </p>
                <LocationPickerMap
                  latitude={latitude}
                  longitude={longitude}
                  onChange={(lat, lng) => {
                    setLatitude(lat);
                    setLongitude(lng);
                  }}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Food Images (Up to 5 photos, max 5MB each)">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-white/[0.02] px-4 py-5 text-center transition-colors hover:border-[#F26B27]/50 hover:bg-white/[0.04]">
                    <ImagePlus className="h-6 w-6 text-[#F26B27]" />
                    <span className="mt-1.5 text-xs font-semibold text-[#F5F5F0]">Click to upload food photos</span>
                    <span className="text-[11px] text-stone-500">JPG, PNG, WEBP</span>
                    <input type="file" accept="image/*" multiple className="hidden" onChange={handleFileChange} />
                  </label>
                  <p className="mt-1.5 text-[11px] text-amber-400/90">
                    Uploaded images are stored privately and remain inaccessible for viewing or tracking proofs until backend malware scanning is configured.
                  </p>
                </FormField>

                <FormField label="Additional Instructions (Optional)">
                  <Textarea
                    rows={4}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Bring thermal containers, use service gate B..."
                  />
                </FormField>
              </div>

              {previews.length > 0 && (
                <div className="flex flex-wrap gap-3">
                  {previews.map((src, idx) => (
                    <div key={idx} className="relative h-20 w-24 overflow-hidden rounded-xl border border-white/15">
                      <img src={src} alt={`Preview ${idx + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        className="absolute right-1 top-1 rounded-full bg-black/80 p-0.5 text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <Button type="submit" loading={submitting} size="lg" className="w-full">
                Validate Safety & Publish Donation
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};
