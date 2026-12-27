import React, { useEffect, useState } from "react";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { HeroSection } from "@/components/landing/HeroSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { ImpactSection } from "@/components/landing/ImpactSection";
import { MissionSection } from "@/components/landing/MissionSection";
import { dashboardApi } from "@/services/api";
import type { PublicImpactStats } from "@/types";

export const LandingPage: React.FC = () => {
  const [stats, setStats] = useState<PublicImpactStats | null>(null);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    dashboardApi
      .publicStats()
      .then(setStats)
      .catch(() => setStatsError(true));
  }, []);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#080908] text-[#F5F5F0]">
      <CinematicNavbar />
      <main>
        <HeroSection stats={stats} />
        <ImpactSection stats={stats} error={statsError} />
        <HowItWorksSection />
        <MissionSection />
      </main>
      <DarkFooter />
    </div>
  );
};
