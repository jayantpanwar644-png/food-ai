import React, { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Building2, HeartHandshake } from "lucide-react";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { LocationPickerMap } from "@/components/maps/LocationPickerMap";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FormField, Input, Select } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { validateRegistrationInput } from "@/lib/authHelpers";
import { extractErrorMessage } from "@/lib/utils";
import type { UserRole } from "@/types";

export const RegisterPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialRole: UserRole = searchParams.get("role") === "ngo" ? "ngo" : "donor";

  const { register } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRole>(initialRole);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [organizationType, setOrganizationType] = useState("Restaurant");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [focusArea, setFocusArea] = useState("Underprivileged Children & Families");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("New Delhi");
  const [latitude, setLatitude] = useState(28.6139);
  const [longitude, setLongitude] = useState(77.209);
  const [serviceRadiusKm, setServiceRadiusKm] = useState("25");
  const [beneficiaryCapacity, setBeneficiaryCapacity] = useState("150");

  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    setError("");
    setInfoMessage("");
    const validationError = validateRegistrationInput({
      email,
      password,
      fullName,
      organizationName,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    try {
      const res = await register({
        role,
        full_name: fullName,
        email: email.trim(),
        phone,
        password,
        organization_name: organizationName,
        organization_type: role === "donor" ? organizationType : undefined,
        registration_number: role === "ngo" ? registrationNumber || null : undefined,
        focus_area: role === "ngo" ? focusArea : undefined,
        address,
        city,
        latitude,
        longitude,
        service_radius_km: Number(serviceRadiusKm) || 25,
        beneficiary_capacity: Number(beneficiaryCapacity) || 100,
      });
      if (res.status === "confirmation_required") {
        setInfoMessage(
          res.message ||
            "Account created! Please check your email and confirm your address before signing in."
        );
        return;
      }
      if (res.user) {
        navigate(res.user.role === "ngo" ? "/ngo/dashboard" : "/donor/dashboard");
      }
    } catch (err) {
      setError(extractErrorMessage(err, "Registration failed. Please check your inputs."));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#080908] text-[#F5F5F0]">
      <CinematicNavbar />

      <div
        className="pointer-events-none fixed inset-0 opacity-[0.1]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
        }}
      />
      <div className="pointer-events-none fixed left-1/2 top-48 h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-[#F26B27]/10 blur-[140px]" />

      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-28 sm:px-6 sm:pt-32">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 text-center"
        >
          <span className="inline-block rounded-full border border-white/15 bg-white/[0.03] px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
            Join the Food Rescue Network
          </span>
          <h1 className="mt-3 font-display text-3xl font-bold text-[#F5F5F0] sm:text-4xl">
            Join FoodBridge AI
          </h1>
          <p className="mt-2 text-sm text-stone-400">
            Create your verified Food Donor or NGO Receiver account.
          </p>
        </motion.div>

        <Card className="border-white/10 bg-[#101210]/90">
          <CardContent className="pt-6">
            {/* Role Selector */}
            <div className="mb-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole("donor")}
                className={`flex items-center justify-center gap-2.5 rounded-2xl border p-4 text-sm font-semibold transition-all ${
                  role === "donor"
                    ? "border-[#F26B27] bg-[#F26B27]/15 text-[#F5F5F0] shadow-[0_0_24px_rgba(242,107,39,0.2)]"
                    : "border-white/10 bg-white/[0.02] text-stone-400 hover:border-white/25 hover:text-white"
                }`}
              >
                <Building2 className={`h-5 w-5 ${role === "donor" ? "text-[#F26B27]" : ""}`} />
                Food Donor
              </button>
              <button
                type="button"
                onClick={() => setRole("ngo")}
                className={`flex items-center justify-center gap-2.5 rounded-2xl border p-4 text-sm font-semibold transition-all ${
                  role === "ngo"
                    ? "border-emerald-500 bg-emerald-950/50 text-[#F5F5F0] shadow-[0_0_24px_rgba(16,185,129,0.2)]"
                    : "border-white/10 bg-white/[0.02] text-stone-400 hover:border-white/25 hover:text-white"
                }`}
              >
                <HeartHandshake className={`h-5 w-5 ${role === "ngo" ? "text-emerald-400" : ""}`} />
                NGO / Receiver
              </button>
            </div>

            {error && (
              <div className="mb-5 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-xs font-medium text-red-300">
                {error}
              </div>
            )}

            {infoMessage && (
              <div className="mb-5 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-xs font-medium text-emerald-300">
                {infoMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Full Name">
                  <Input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Priya Sharma"
                  />
                </FormField>
                <FormField label="Phone Number">
                  <Input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 9876543210"
                  />
                </FormField>
                <FormField label="Email Address">
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contact@organization.org"
                  />
                </FormField>
                <FormField label="Password" hint="Min 8 chars, include letters & numbers">
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                  />
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={role === "donor" ? "Donor Organization Name" : "NGO / Charity Name"}>
                  <Input
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder={role === "donor" ? "Grand Heritage Hotel" : "Hope Meals Foundation"}
                  />
                </FormField>

                {role === "donor" ? (
                  <FormField label="Organization Type">
                    <Select value={organizationType} onChange={(e) => setOrganizationType(e.target.value)}>
                      <option value="Hotel">Hotel</option>
                      <option value="Restaurant">Restaurant</option>
                      <option value="Wedding Venue">Wedding Venue</option>
                      <option value="Catering Service">Catering Service</option>
                      <option value="Event Organizer">Event Organizer</option>
                      <option value="Corporate Cafeteria">Corporate Cafeteria</option>
                    </Select>
                  </FormField>
                ) : (
                  <FormField label="NGO Registration No. (Optional)">
                    <Input
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                      placeholder="NGO-REG-2024-881"
                    />
                  </FormField>
                )}
              </div>

              {role === "ngo" && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <FormField label="Primary Focus Area">
                    <Input
                      value={focusArea}
                      onChange={(e) => setFocusArea(e.target.value)}
                      placeholder="Children & Community Kitchen"
                    />
                  </FormField>
                  <FormField label="Service Radius (km)">
                    <Input
                      type="number"
                      min={1}
                      max={500}
                      value={serviceRadiusKm}
                      onChange={(e) => setServiceRadiusKm(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Daily Beneficiary Capacity">
                    <Input
                      type="number"
                      min={1}
                      value={beneficiaryCapacity}
                      onChange={(e) => setBeneficiaryCapacity(e.target.value)}
                    />
                  </FormField>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="City / Area">
                  <Input required value={city} onChange={(e) => setCity(e.target.value)} placeholder="Sonipat" />
                </FormField>
                <FormField label="Street Address">
                  <Input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Sector 14, Main Market Road"
                  />
                </FormField>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Pin Your Exact Organization Location
                </p>
                <LocationPickerMap
                  latitude={latitude}
                  longitude={longitude}
                  onChange={(lat, lng) => {
                    setLatitude(lat);
                    setLongitude(lng);
                  }}
                  height="230px"
                />
              </div>

              <Button type="submit" loading={loading} size="lg" className="w-full">
                Create {role === "donor" ? "Food Donor" : "NGO"} Account
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <p className="mt-5 border-t border-white/10 pt-4 text-center text-xs text-stone-400">
              Already registered?{" "}
              <Link to="/login" className="font-semibold text-[#F26B27] hover:underline">
                Sign in here
              </Link>
            </p>
          </CardContent>
        </Card>
      </main>
      <DarkFooter />
    </div>
  );
};
