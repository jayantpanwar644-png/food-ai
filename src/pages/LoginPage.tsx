import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, KeyRound, Leaf, Mail } from "lucide-react";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FormField, Input } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { parseAuthCallbackParams } from "@/lib/authHelpers";
import { supabase } from "@/lib/supabase";
import { extractErrorMessage } from "@/lib/utils";
import { authApi } from "@/services/api";

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [mode, setMode] = useState<"login" | "forgot" | "reset">("login");
  const [newPassword, setNewPassword] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    const { error: cbError, type } = parseAuthCallbackParams(
      window.location.search,
      window.location.hash
    );
    if (cbError) {
      setError(cbError);
    } else if (type === "recovery") {
      setMode("reset");
      setInfoMessage("Recovery link verified. Enter your new password below.");
    } else if (type === "signup") {
      setInfoMessage("Email confirmed! Sign in below to complete your organization setup.");
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("reset");
        setInfoMessage("Recovery link verified. Enter your new password below.");
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError("");
    setLoading(true);
    try {
      const user = await login(email, password);
      navigate(user.role === "ngo" ? "/ngo/dashboard" : "/donor/dashboard");
    } catch (err) {
      setError(extractErrorMessage(err, "Invalid email or password."));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError("");
    setInfoMessage("");
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email.trim().toLowerCase());
      setInfoMessage(res.message);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    submittingRef.current = true;
    setError("");
    setInfoMessage("");
    setLoading(true);
    try {
      const res = await authApi.resetPassword({ new_password: newPassword });
      setInfoMessage(res.message);
      setMode("login");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#080908] text-[#F5F5F0]">
      <CinematicNavbar />

      {/* Subtle architectural dark grid + ambient glowing aura */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: "radial-gradient(circle at 50% 42%, black 25%, transparent 90%)",
        }}
      />
      <div className="pointer-events-none fixed left-1/2 top-1/3 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F26B27]/12 blur-[130px]" />
      <div className="pointer-events-none fixed left-1/2 top-2/3 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1B4332]/25 blur-[110px]" />

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16 pt-28 sm:pt-32">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-7 text-center"
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F26B27] to-[#C84B12] text-white shadow-[0_0_28px_rgba(242,107,39,0.45)]">
            <Leaf className="h-6 w-6" />
          </div>
          <span className="inline-block rounded-full border border-white/15 bg-white/[0.03] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-stone-300">
            Secure Portal Access
          </span>
          <h1 className="mt-3 font-display text-3xl font-bold text-[#F5F5F0] sm:text-4xl">
            {mode === "login"
              ? "Welcome Back"
              : mode === "forgot"
              ? "Reset Password"
              : "Set New Password"}
          </h1>
          <p className="mt-2 text-sm text-stone-400">
            Sign in to your FoodBridge AI donor or NGO workspace.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.08 }}
        >
          <Card className="border-white/10 bg-[#101210]/90">
            <CardContent className="pt-6">
              {error && (
                <div className="mb-4 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-xs font-medium text-red-300">
                  {error}
                </div>
              )}
              {infoMessage && (
                <div className="mb-4 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-xs font-medium text-emerald-300 break-all">
                  {infoMessage}
                </div>
              )}

              {mode === "login" && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <FormField label="Email Address">
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-500" />
                      <Input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@organization.org"
                        className="pl-10"
                      />
                    </div>
                  </FormField>

                  <FormField label="Password">
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-500" />
                      <Input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="pl-10"
                      />
                    </div>
                  </FormField>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setInfoMessage("");
                        setMode("forgot");
                      }}
                      className="text-xs font-medium text-[#F26B27] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <Button type="submit" loading={loading} className="w-full" size="lg">
                    Sign In
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>
              )}

              {mode === "forgot" && (
                <form onSubmit={handleForgot} className="space-y-4">
                  <FormField label="Account Email">
                    <Input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@organization.org"
                    />
                  </FormField>
                  <Button type="submit" loading={loading} className="w-full" size="lg">
                    Send Reset Link
                  </Button>
                  <button
                    type="button"
                    onClick={() => setMode("login")}
                    className="w-full text-center text-xs font-medium text-stone-400 hover:text-[#F5F5F0]"
                  >
                    Back to Sign In
                  </button>
                </form>
              )}

              {mode === "reset" && (
                <form onSubmit={handleReset} className="space-y-4">
                  <FormField label="New Password" hint="Minimum 6 characters">
                    <Input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New strong password"
                    />
                  </FormField>
                  <Button type="submit" loading={loading} className="w-full" size="lg">
                    Update Password
                  </Button>
                  <button
                    type="button"
                    onClick={() => setMode("login")}
                    className="w-full text-center text-xs font-medium text-stone-400 hover:text-[#F5F5F0]"
                  >
                    Back to Sign In
                  </button>
                </form>
              )}

              <p className="mt-6 border-t border-white/10 pt-5 text-center text-xs text-stone-400">
                New to FoodBridge AI?{" "}
                <Link to="/register" className="font-semibold text-[#F26B27] hover:underline">
                  Create an account
                </Link>
              </p>
            </CardContent>
          </Card>
        </motion.div>
      </main>
      <DarkFooter />
    </div>
  );
};
