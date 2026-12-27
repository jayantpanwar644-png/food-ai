import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { HeroSection } from "@/components/landing/HeroSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { ImpactSection } from "@/components/landing/ImpactSection";
import { MissionSection } from "@/components/landing/MissionSection";
import { dashboardApi } from "@/services/api";
import type { PublicImpactStats } from "@/types";

export const LandingPage: React.FC = () => {
  const { hash } = useLocation();
  const [stats, setStats] = useState<PublicImpactStats | null>(null);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    const id = hash.replace(/^#/, "");
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [hash]);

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
