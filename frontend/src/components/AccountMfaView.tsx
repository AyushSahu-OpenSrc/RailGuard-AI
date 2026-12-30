import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
  ApiError,
  confirmMfa,
  disableMfa,
  fetchSessions,
  logoutAllSessions,
  revokeSession,
  setupMfa,
} from "../api";
import type { MfaSetupResponse, SessionItem, UserProfile } from "../types";

interface AccountMfaViewProps {
  user: UserProfile;
  onUserUpdated: () => Promise<void>;
  onSignedOut: () => void;
}

export function AccountMfaView({ user, onUserUpdated, onSignedOut }: AccountMfaViewProps) {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [mfaSetup, setMfaSetup] = useState<MfaSetupResponse | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const list = await fetchSessions();
      setSessions(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load active sessions.");
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handleStartMfa() {
    setError(null);
    setNotice(null);
    setRecoveryCodes(null);
    setBusy(true);
    try {
      const setup = await setupMfa();
      setMfaSetup(setup);
      setVerifyCode("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not start MFA enrollment.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmMfa(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await confirmMfa(verifyCode.trim());
      setRecoveryCodes(res.recovery_codes);
      setMfaSetup(null);
      setVerifyCode("");
      setNotice(res.message);
      await onUserUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "MFA confirmation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableMfa(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await disableMfa({ password: disablePassword, code: disableCode.trim() });
      setDisablePassword("");
      setDisableCode("");
      setRecoveryCodes(null);
      setNotice(res.message);
      await onUserUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not disable MFA.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSession(sessionId: string, isCurrent: boolean) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await revokeSession(sessionId);
      setNotice("Session revoked.");
      if (isCurrent) {
        onSignedOut();
        return;
      }
      await loadSessions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke session.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogoutAll() {
    setError(null);
    setBusy(true);
    try {
      await logoutAllSessions();
      onSignedOut();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke all sessions.");
      setBusy(false);
    }
  }

  async function handleCopyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${label} copied to clipboard.`);
    } catch {
      setError("Clipboard access denied by browser; please copy manually.");
    }
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rg-glass rounded-2xl p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-rg-ink">
                Multi-Factor Authentication (TOTP)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                RFC 6238 authenticator app protection with Fernet-encrypted secrets and single-use
                recovery codes.
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                user.mfa_enabled
                  ? "bg-rg-mint text-rg-mint-accent"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {user.mfa_enabled ? "Enabled" : "Disabled"}
            </span>
          </div>

          {!user.mfa_enabled && !mfaSetup && (
            <button
              type="button"
              onClick={handleStartMfa}
              disabled={busy}
              className="rg-btn-primary mt-5"
            >
              {busy ? "Preparing…" : "Set Up Authenticator App"}
            </button>
          )}

          {mfaSetup && (
            <div className="mt-5 space-y-4 rounded-2xl border border-blue-100 bg-white/80 p-4">
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <img
                  src={mfaSetup.qr_svg_data_uri}
                  alt="TOTP authenticator QR code"
                  className="h-36 w-36 rounded-xl border border-slate-200 bg-white p-2"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    1. Scan the QR code or copy the manual setup key into your authenticator app:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="break-all rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs text-slate-800">
                      {mfaSetup.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(mfaSetup.secret, "Setup key")}
                      className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                    >
                      Copy Key
                    </button>
                  </div>
                </div>
              </div>

              <form onSubmit={handleConfirmMfa} className="space-y-2.5">
                <label htmlFor="mfa-enroll-code" className="block text-xs font-semibold text-slate-700">
                  2. Enter the 6-digit code from your authenticator app
                </label>
                <input
                  id="mfa-enroll-code"
                  type="text"
                  inputMode="numeric"
                  aria-label="6-digit authenticator code"
                  placeholder="Enter 6-digit code"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  className="rg-input w-full font-mono tracking-widest"
                  required
                />
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={busy} className="rg-btn-primary flex-1">
                    Confirm & Enable
                  </button>
                  <button
                    type="button"
                    onClick={() => setMfaSetup(null)}
                    className="rg-btn-secondary"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {recoveryCodes && (
            <div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-violet-950">
                  Save these single-use recovery codes (shown only once):
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyText(recoveryCodes.join("\n"), "Recovery codes")}
                  className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                >
                  Copy All
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {recoveryCodes.map((code) => (
                  <code
                    key={code}
                    className="rounded-lg bg-white/90 px-2.5 py-1.5 text-center text-xs font-semibold text-slate-900"
                  >
                    {code}
                  </code>
                ))}
              </div>
            </div>
          )}

          {user.mfa_enabled && (
            <form
              onSubmit={handleDisableMfa}
              className="mt-5 space-y-3 rounded-2xl border border-slate-200/80 bg-white/75 p-4"
            >
              <p className="text-xs font-semibold text-slate-700">
                Disable MFA (requires current password and a live TOTP/recovery code)
              </p>
              <input
                type="password"
                placeholder="Current password"
                aria-label="Current password to disable MFA"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                className="rg-input"
                required
              />
              <input
                type="text"
                placeholder="6-digit TOTP or recovery code"
                aria-label="Verification code to disable MFA"
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                className="rg-input font-mono"
                required
              />
              <button type="submit" disabled={busy} className="rg-btn-danger">
                Disable MFA
              </button>
            </form>
          )}
        </section>

        <section className="rg-glass rounded-2xl p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-rg-ink">Active Sessions</h2>
              <p className="mt-1 text-xs text-slate-600">
                Rotating refresh token families. Replayed tokens automatically revoke the full
                family.
              </p>
            </div>
            <button type="button" onClick={handleLogoutAll} disabled={busy} className="rg-btn-danger">
              Revoke All Sessions
            </button>
          </div>

          {loadingSessions ? (
            <p className="mt-5 text-sm text-slate-500">Loading active sessions…</p>
          ) : sessions.length === 0 ? (
            <p className="mt-5 text-sm text-slate-500">No active refresh sessions found.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {sessions.map((sess) => (
                <div
                  key={sess.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-xs font-semibold text-rg-ink">
                        {sess.user_agent}
                      </span>
                      {sess.is_current && (
                        <span className="rounded-full bg-rg-mint px-2 py-0.5 text-[11px] font-semibold text-rg-mint-accent">
                          Current
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      IP: {sess.ip_address} · Expires:{" "}
                      {new Date(sess.expires_at).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevokeSession(sess.id, sess.is_current)}
                    className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
