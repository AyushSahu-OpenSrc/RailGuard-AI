import { type FormEvent, useState } from "react";

import { ApiError, loginUser, registerUser, verifyMfaLogin } from "../api";
import type { UserProfile } from "../types";
import { LockIcon, ShieldIcon } from "./Icons";

interface AuthViewsProps {
  apiOnline: boolean;
  onAuthenticated: (user: UserProfile) => void;
}

type AuthMode = "login" | "register" | "mfa";

function evaluatePasswordRules(pw: string) {
  return [
    { label: "12+ characters", ok: pw.length >= 12 },
    { label: "Uppercase letter", ok: /[A-Z]/.test(pw) },
    { label: "Lowercase letter", ok: /[a-z]/.test(pw) },
    { label: "Digit (0–9)", ok: /\d/.test(pw) },
    { label: "Special symbol", ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export function AuthViews({ apiOnline, onAuthenticated }: AuthViewsProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mfaChallengeToken, setMfaChallengeToken] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const rules = evaluatePasswordRules(password);
  const allRulesMet = rules.every((r) => r.ok);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError("Please enter both your email address and password.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginUser({ email: email.trim(), password });
      if (res.mfa_required && res.mfa_challenge_token) {
        setMfaChallengeToken(res.mfa_challenge_token);
        setMfaCode("");
        setMode("mfa");
        setNotice("Enter your 6-digit authenticator code or a single-use recovery code.");
        return;
      }
      if (res.user) {
        onAuthenticated(res.user);
      } else {
        setError("Unexpected login response. Please try again.");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to reach the authentication API.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMfaSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!mfaCode.trim()) {
      setError("Please enter your verification or recovery code.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await verifyMfaLogin({
        mfa_challenge_token: mfaChallengeToken,
        code: mfaCode.trim(),
      });
      if (res.user) {
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Verification failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (fullName.trim().length < 2) {
      setError("Please provide your full name (at least 2 characters).");
      return;
    }
    if (!allRulesMet) {
      setError("Please satisfy every password strength requirement below.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await registerUser({
        email: email.trim(),
        full_name: fullName.trim(),
        password,
      });
      setPassword("");
      setConfirmPassword("");
      setMode("login");
      setNotice("Account created with lowest-privilege Viewer access. You may now sign in.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-12 lg:items-center">
      <section className="rg-glass rounded-3xl p-7 sm:p-9 lg:col-span-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-rg-blue bg-rg-blue/55 px-3.5 py-1.5 text-xs font-semibold text-blue-900">
          <ShieldIcon className="h-4 w-4 text-rg-primary" />
          Light Glass Design System · Advisory Prototype
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-rg-ink sm:text-4xl">
          RailGuard AI
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-rg-muted sm:text-base">
          PS 07 — Defect Growth Propagation Analysis in Rails and Welds. Protected by Argon2id
          hashing, rotating HTTP-only sessions, CSRF tokens, TOTP MFA, least-privilege RBAC/ABAC,
          and tamper-evident SHA-256 audit logging.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-rg-blue bg-rg-blue-soft/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-rg-primary">
              Provenance Mode
            </p>
            <p className="mt-1 text-sm font-semibold text-rg-ink">Synthetic Research Data</p>
            <p className="mt-1 text-xs text-rg-muted">
              Not validated for real-world railway operations.
            </p>
          </div>
          <div className="rounded-2xl border border-teal-200/80 bg-rg-mint-soft/85 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-rg-mint-accent">
              Safety Boundary
            </p>
            <p className="mt-1 text-sm font-semibold text-rg-ink">Advisory Only</p>
            <p className="mt-1 text-xs text-slate-600">
              Zero autonomous control of railway infrastructure.
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2 text-xs text-slate-600">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              apiOnline ? "bg-emerald-500" : "bg-amber-400"
            }`}
          />
          {apiOnline ? "Backend security API connected" : "Checking or awaiting backend API…"}
        </div>
      </section>

      <section className="rg-glass-strong rounded-3xl p-6 sm:p-8 lg:col-span-6">
        {mode !== "mfa" && (
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100/80 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => switchMode("login")}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => switchMode("register")}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                mode === "register"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {notice && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900">
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-900"
          >
            {error}
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@railguard-demo.org"
                className="rg-input"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="rg-input"
              />
            </div>
            <button type="submit" disabled={submitting} className="rg-btn-primary w-full">
              <LockIcon className="h-4 w-4" />
              {submitting ? "Signing in…" : "Sign In Securely"}
            </button>
          </form>
        )}

        {mode === "register" && (
          <form onSubmit={handleRegisterSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="reg-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className="rg-input"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@railguard-demo.org"
                className="rg-input"
              />
            </div>
            <div>
              <label htmlFor="reg-password" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 12 characters"
                className="rg-input"
              />
              <ul className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
                {rules.map((rule) => (
                  <li
                    key={rule.label}
                    className={`rounded-lg px-2 py-1 font-medium ${
                      rule.ok
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-slate-100/80 text-slate-500"
                    }`}
                  >
                    {rule.ok ? "✓ " : "○ "}
                    {rule.label}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <label htmlFor="reg-confirm" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="rg-input"
              />
            </div>
            <p className="rounded-xl bg-violet-50/80 px-3.5 py-2.5 text-xs text-violet-900">
              Self-registered accounts receive least-privilege <strong>Viewer</strong> access with
              no division scopes until assigned by a Security Administrator.
            </p>
            <button type="submit" disabled={submitting} className="rg-btn-primary w-full">
              {submitting ? "Creating account…" : "Create Account"}
            </button>
          </form>
        )}

        {mode === "mfa" && (
          <form onSubmit={handleMfaSubmit} className="space-y-4" noValidate>
            <div>
              <h2 className="text-lg font-bold text-rg-ink">Multi-Factor Verification</h2>
              <p className="mt-1 text-sm text-rg-muted">
                Enter the 6-digit TOTP code from your authenticator app, or a single-use recovery
                code (<code className="font-mono text-xs">XXXXX-XXXXX</code>).
              </p>
            </div>
            <div>
              <label htmlFor="mfa-code" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Verification / Recovery Code
              </label>
              <input
                id="mfa-code"
                type="text"
                autoComplete="one-time-code"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456 or A1B2C-D3E4F"
                className="rg-input font-mono tracking-wider"
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="submit" disabled={submitting} className="rg-btn-primary flex-1">
                {submitting ? "Verifying…" : "Verify & Sign In"}
              </button>
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="rg-btn-secondary"
              >
                Back
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
