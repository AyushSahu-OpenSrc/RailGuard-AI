import { type FormEvent, useCallback, useEffect, useState } from "react";

import { ApiError, adminFetchUsers, adminUpdateAccess, fetchDivisions } from "../api";
import type { Role, UserProfile } from "../types";

export function AdminAccessView() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [divisions, setDivisions] = useState<string[]>(["NR", "CR", "WR", "ER", "SR"]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<Role>("viewer");
  const [clearance, setClearance] = useState(1);
  const [scopes, setScopes] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [userList, divList] = await Promise.all([adminFetchUsers(), fetchDivisions()]);
      setUsers(userList);
      setDivisions(divList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openEditor(u: UserProfile) {
    setEditing(u);
    setRole(u.role);
    setClearance(u.clearance_level);
    setScopes(u.division_scopes);
    setIsActive(u.is_active);
    setError(null);
    setNotice(null);
  }

  function toggleScope(code: string) {
    setScopes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await adminUpdateAccess(editing.id, {
        role,
        division_scopes: scopes,
        clearance_level: clearance,
        is_active: isActive,
      });
      setNotice(`Updated access policy for ${editing.email}.`);
      setEditing(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Update failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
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

      <section className="rg-glass rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-rg-ink">User Access & ABAC Management</h2>
            <p className="mt-1 text-xs text-slate-600">
              Assign least-privilege roles, division scopes, and clearance levels. Every change is
              logged in the immutable audit chain.
            </p>
          </div>
          <button type="button" onClick={() => void loadData()} className="rg-btn-secondary !text-xs">
            Refresh
          </button>
        </div>

        {loading ? (
          <p className="mt-5 text-sm text-slate-500">Loading directory…</p>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Scopes</th>
                  <th className="px-4 py-3">Clearance</th>
                  <th className="px-4 py-3">MFA</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-blue-50/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-rg-ink">{u.full_name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-rg-blue px-2.5 py-0.5 text-xs font-semibold text-rg-blue-accent">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.division_scopes.length > 0 ? (
                          u.division_scopes.map((s) => (
                            <span
                              key={s}
                              className="rounded-full bg-rg-lavender px-2 py-0.5 text-[11px] font-semibold text-rg-lavender-accent"
                            >
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400">None</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-xs font-semibold text-slate-700">
                      L{u.clearance_level}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {u.mfa_enabled ? (
                        <span className="font-semibold text-emerald-700">On</span>
                      ) : (
                        <span className="text-slate-500">Off</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.is_active
                            ? "bg-rg-mint text-rg-mint-accent"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {u.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditor(u)}
                        className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                      >
                        Manage Access
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-access-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSave}
            className="rg-glass-strong w-full max-w-lg space-y-4 rounded-3xl p-6"
          >
            <div>
              <h3 id="edit-access-title" className="text-lg font-bold text-rg-ink">
                Manage Access Policy
              </h3>
              <p className="text-xs text-slate-600">{editing.email}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-role" className="mb-1 block text-xs font-semibold text-slate-700">
                  Role
                </label>
                <select
                  id="edit-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className="rg-input"
                >
                  <option value="viewer">viewer</option>
                  <option value="analyst">analyst</option>
                  <option value="engineer_reviewer">engineer_reviewer</option>
                  <option value="security_admin">security_admin</option>
                </select>
              </div>
              <div>
                <label htmlFor="edit-clr" className="mb-1 block text-xs font-semibold text-slate-700">
                  Clearance Level
                </label>
                <select
                  id="edit-clr"
                  value={clearance}
                  onChange={(e) => setClearance(Number(e.target.value))}
                  className="rg-input"
                >
                  <option value={1}>Level 1</option>
                  <option value={2}>Level 2</option>
                  <option value={3}>Level 3</option>
                </select>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700">Division Scopes (ABAC)</p>
              <div className="flex flex-wrap gap-2">
                {divisions.map((code) => {
                  const selected = scopes.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => toggleScope(code)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        selected
                          ? "bg-violet-600 text-white"
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-violet-50"
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
                {role === "security_admin" && (
                  <button
                    type="button"
                    onClick={() => toggleScope("*")}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      scopes.includes("*")
                        ? "bg-blue-600 text-white"
                        : "border border-blue-200 bg-blue-50 text-blue-700"
                    }`}
                  >
                    * (All Admin)
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-200"
              />
              Account active
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rg-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rg-btn-primary">
                {saving ? "Saving…" : "Save Policy"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
