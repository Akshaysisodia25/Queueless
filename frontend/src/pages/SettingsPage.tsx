import React, { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export function SettingsPage() {
  const { user, darkMode, toggleDarkMode, refreshUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [preferredLocation, setPreferredLocation] = useState('Indiranagar, Bengaluru');
  const [maximumDistance, setMaximumDistance] = useState(15);
  const [maximumWaitingTime, setMaximumWaitingTime] = useState(45);
  const [telegramChatId, setTelegramChatId] = useState('');
  const [inApp, setInApp] = useState(true);
  const [emailNotif, setEmailNotif] = useState(false);
  const [telegramNotif, setTelegramNotif] = useState(false);
  const [autoRescheduleEnabled, setAutoRescheduleEnabled] = useState(false);
  const [maxReschedDist, setMaxReschedDist] = useState(10);
  const [sameProviderOnly, setSameProviderOnly] = useState(false);
  const [minWaitImprovement, setMinWaitImprovement] = useState(15);

  useEffect(() => {
    (async () => {
      try {
        const pref = await api.getPreferences();
        setPreferredLocation(pref.preferredLocation ?? 'Bengaluru');
        setMaximumDistance(pref.maximumDistance ?? 15);
        setMaximumWaitingTime(pref.maximumWaitingTime ?? 45);
        setTelegramChatId(pref.telegramChatId ?? '');
        setAutoRescheduleEnabled(Boolean(pref.autoRescheduleEnabled));
        setInApp(pref.notificationPreferences?.inApp !== false);
        setEmailNotif(Boolean(pref.notificationPreferences?.email));
        setTelegramNotif(Boolean(pref.notificationPreferences?.telegram));
        setMaxReschedDist(pref.reschedulingConstraints?.maxDistanceKm ?? 10);
        setSameProviderOnly(Boolean(pref.reschedulingConstraints?.sameProviderOnly));
        setMinWaitImprovement(pref.reschedulingConstraints?.minWaitImprovementMinutes ?? 15);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load preferences');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      await api.updatePreferences({
        preferredLocation,
        maximumDistance: Number(maximumDistance),
        maximumWaitingTime: Number(maximumWaitingTime),
        telegramChatId: telegramChatId.trim() || null,
        autoRescheduleEnabled,
        notificationPreferences: {
          inApp,
          email: emailNotif,
          telegram: telegramNotif
        },
        reschedulingConstraints: {
          maxDistanceKm: Number(maxReschedDist),
          sameProviderOnly,
          minWaitImprovementMinutes: Number(minWaitImprovement)
        }
      });
      await refreshUser();
      setSavedMsg('Preferences saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="py-10 text-center text-sm text-slate-500">Loading settings...</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings &amp; Preferences</h1>
        <p className="text-sm text-slate-500">
          Configure discovery defaults, notification channels, and strict auto-rescheduling guardrails.
        </p>
      </div>

      {/* Profile Summary */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">{user?.name}</p>
            <p className="text-xs text-slate-500">
              {user?.email} · Role: {user?.role}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleDarkMode}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Theme: {darkMode ? 'Dark' : 'Light'}
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        {savedMsg && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {savedMsg}
          </div>
        )}
        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {/* Discovery Constraints */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold">Location &amp; Wait Constraints</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Preferred Location
              </label>
              <input
                type="text"
                value={preferredLocation}
                onChange={(e) => setPreferredLocation(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Max Waiting Time (min)
              </label>
              <input
                type="number"
                min={5}
                max={360}
                value={maximumWaitingTime}
                onChange={(e) => setMaximumWaitingTime(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Max Travel Distance (km)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={maximumDistance}
                onChange={(e) => setMaximumDistance(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
        </div>

        {/* Notifications */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold">Notification Channels</h2>
          <div className="space-y-2.5 text-sm">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={inApp}
                onChange={(e) => setInApp(e.target.checked)}
                className="rounded border-slate-300 text-teal-600"
              />
              <span>In-App Real-Time Notifications</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={emailNotif}
                onChange={(e) => setEmailNotif(e.target.checked)}
                className="rounded border-slate-300 text-teal-600"
              />
              <span>Email Notifications (requires SMTP configuration)</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={telegramNotif}
                onChange={(e) => setTelegramNotif(e.target.checked)}
                className="rounded border-slate-300 text-teal-600"
              />
              <span>Telegram Bot Notifications</span>
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Telegram Chat ID (optional)
            </label>
            <input
              type="text"
              value={telegramChatId}
              onChange={(e) => setTelegramChatId(e.target.value)}
              placeholder="e.g. 123456789"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        {/* Auto-Rescheduling Guardrails */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold">Automatic Rescheduling</h2>
              <p className="text-xs text-slate-500">
                Disabled by default. When enabled, the agent only auto-reschedules if all constraints
                below are strictly met; otherwise it requests fresh confirmation.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoRescheduleEnabled}
              onChange={(e) => setAutoRescheduleEnabled(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-600"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Max Distance for Auto-Move (km)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={maxReschedDist}
                onChange={(e) => setMaxReschedDist(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Min Wait Savings Required (min)
              </label>
              <input
                type="number"
                min={5}
                max={180}
                value={minWaitImprovement}
                onChange={(e) => setMinWaitImprovement(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={sameProviderOnly}
              onChange={(e) => setSameProviderOnly(e.target.checked)}
              className="rounded border-slate-300 text-teal-600"
            />
            <span>Same Provider Only (do not switch clinics/branches automatically)</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-md bg-teal-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Settings
        </button>
      </form>
    </div>
  );
}
