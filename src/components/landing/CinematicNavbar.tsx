import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Leaf, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export const CinematicNavbar: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const dashboardPath = user?.role === "ngo" ? "/ngo/dashboard" : "/donor/dashboard";

  const scrollToSection = (id: string) => {
    setDrawerOpen(false);
    if (location.pathname !== "/") {
      navigate(id === "home" ? "/" : `/#${id}`);
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const centerLinks = [
    { label: "Home", href: "/", sectionId: "home" },
    { label: "How It Works", href: "/#how-it-works", sectionId: "how-it-works" },
    { label: "Our Impact", href: "/#impact", sectionId: "impact" },
    { label: "About", to: "/about" },
    { label: "Partners", href: "/#partners", sectionId: "partners" },
    { label: "Contact", to: "/contact" },
  ];

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
          scrolled
            ? "border-b border-white/10 bg-[#080908]/85 py-3 shadow-lg backdrop-blur-xl"
            : "bg-transparent py-5"
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Left: Brand + Animated Hamburger */}
          <div className="flex items-center gap-4">
            <Link to="/" className="group flex items-center gap-2.5">
              <motion.div
                whileHover={{ rotate: 12, scale: 1.06 }}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F26B27] to-[#C84B12] text-white shadow-[0_0_20px_rgba(242,107,39,0.45)]"
              >
                <Leaf className="h-5 w-5" />
              </motion.div>
              <span className="font-display text-lg font-bold tracking-tight text-[#F5F5F0]">
                FoodBridge <span className="text-[#F26B27]">AI</span>
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="group flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-stone-300 transition-colors hover:border-white/25 hover:text-white"
              aria-label="Open menu"
            >
              <span className="flex flex-col gap-1">
                <span className="block h-[1.5px] w-4 bg-current transition-transform group-hover:translate-x-0.5" />
                <span className="block h-[1.5px] w-3 bg-current transition-all group-hover:w-4" />
              </span>
              <span className="hidden sm:inline">Menu</span>
            </button>
          </div>

          {/* Center Navigation */}
          <nav className="hidden items-center gap-6 lg:flex">
            {centerLinks.map((item) =>
              item.to ? (
                <Link
                  key={item.label}
                  to={item.to}
                  className="text-xs font-medium tracking-wide text-stone-400 transition-colors hover:text-[#F5F5F0]"
                >
                  <span className="mr-1.5 text-[#F26B27]/70">·</span>
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={(e) => {
                    if (item.sectionId) {
                      e.preventDefault();
                      scrollToSection(item.sectionId);
                    }
                  }}
                  className="text-xs font-medium tracking-wide text-stone-400 transition-colors hover:text-[#F5F5F0]"
                >
                  <span className="mr-1.5 text-[#F26B27]/70">·</span>
                  {item.label}
                </a>
              )
            )}
          </nav>

          {/* Right Auth Actions */}
          <div className="flex items-center gap-4">
            {user ? (
              <Link
                to={dashboardPath}
                className="group inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.05] py-1.5 pl-2 pr-4 text-xs font-semibold text-[#F5F5F0] transition-all hover:border-[#F26B27]/60 hover:bg-white/[0.09]"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F26B27] text-white shadow-[0_0_14px_rgba(242,107,39,0.6)] transition-transform group-hover:translate-x-0.5">
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden text-xs font-semibold text-[#F26B27] transition-colors hover:text-[#ff8648] sm:inline-block"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="group inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-[#121412]/90 py-1.5 pl-2 pr-4 text-xs font-semibold text-[#F5F5F0] shadow-[0_0_24px_rgba(0,0,0,0.6)] transition-all hover:border-[#F26B27]/60 hover:bg-[#191c19]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-r from-[#F26B27] to-[#D95516] text-white shadow-[0_0_16px_rgba(242,107,39,0.65)] transition-transform group-hover:scale-105">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Animated Slide-Down Luxury Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#080908]/95 backdrop-blur-2xl"
          >
            <div className="mx-auto flex h-full max-w-5xl flex-col justify-between px-6 py-8">
              <div className="flex items-center justify-between">
                <span className="font-display text-xl font-bold text-[#F5F5F0]">
                  FoodBridge <span className="text-[#F26B27]">AI</span>
                </span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-full border border-white/15 p-2.5 text-stone-300 transition-colors hover:border-[#F26B27] hover:text-white"
                  aria-label="Close menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {centerLinks.map((item, idx) =>
                  item.to ? (
                    <motion.div
                      key={item.label}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.05 }}
                    >
                      <Link
                        to={item.to}
                        onClick={() => setDrawerOpen(false)}
                        className="block rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-4 font-display text-2xl font-semibold text-[#F5F5F0] transition-colors hover:border-[#F26B27]/50 hover:text-[#F26B27]"
                      >
                        {item.label}
                      </Link>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={item.label}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.05 }}
                    >
                      <a
                        href={item.href}
                        onClick={(e) => {
                          if (item.sectionId) {
                            e.preventDefault();
                            scrollToSection(item.sectionId);
                          } else {
                            setDrawerOpen(false);
                          }
                        }}
                        className="block rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-4 font-display text-2xl font-semibold text-[#F5F5F0] transition-colors hover:border-[#F26B27]/50 hover:text-[#F26B27]"
                      >
                        {item.label}
                      </a>
                    </motion.div>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6">
                <p className="text-xs text-stone-400">
                  Don&apos;t Waste Food. Bridge the Gap. Feed Lives.
                </p>
                <div className="flex gap-3">
                  {user ? (
                    <Link
                      to={dashboardPath}
                      onClick={() => setDrawerOpen(false)}
                      className="rounded-full bg-[#F26B27] px-6 py-2.5 text-xs font-semibold text-white"
                    >
                      Open Dashboard
                    </Link>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        onClick={() => setDrawerOpen(false)}
                        className="rounded-full border border-white/20 px-6 py-2.5 text-xs font-semibold text-white"
                      >
                        Login
                      </Link>
                      <Link
                        to="/register"
                        onClick={() => setDrawerOpen(false)}
                        className="rounded-full bg-[#F26B27] px-6 py-2.5 text-xs font-semibold text-white"
                      >
                        Get Started
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
