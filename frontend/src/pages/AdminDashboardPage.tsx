import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle, Play, Plus, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { formatCategoryLabel, formatTimeOnly } from '../utils/format';

export function AdminDashboardPage() {
  const { health } = useAuth();
  const [providers, setProviders] = useState<any[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [delayMinutes, setDelayMinutes] = useState(25);
  const [delayReason, setDelayReason] = useState('Emergency case occupying consultation counter');

  // Create Slot Form
  const [slotServiceId, setSlotServiceId] = useState('');
  const [slotStartOffsetMin, setSlotStartOffsetMin] = useState(60);

  const loadProviders = async () => {
    setLoading(true);
    try {
      const list = await api.listAdminProviders();
      setProviders(list);
      if (list.length > 0 && !selectedProviderId) {
        setSelectedProviderId(list[0].id);
        setSlotServiceId(list[0].services?.[0]?.id ?? '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administered providers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProviders();
  }, []);

  const activeProvider = providers.find((p) => p.id === selectedProviderId) ?? providers[0];

  const handleAction = async (fn: () => Promise<any>, successMsg: string) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback(
        `${successMsg}${res?.delayActions?.length ? ` (${res.delayActions.length} user action(s) triggered)` : ''}`
      );
      await loadProviders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed');
    }
  };

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProvider || !slotServiceId) return;
    const start = new Date(Date.now() + slotStartOffsetMin * 60000);
    const end = new Date(start.getTime() + 30 * 60000);
    await handleAction(
      () =>
        api.createSlot({
          providerId: activeProvider.id,
          serviceId: slotServiceId,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          capacity: 3
        }),
      'New appointment slot created'
    );
  };

  if (loading) {
    return <p className="py-10 text-center text-sm text-slate-500">Loading Provider Admin console...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-600" />
            <h1 className="text-2xl font-semibold tracking-tight">Provider Admin Console</h1>
          </div>
          <p className="text-sm text-slate-500">
            Manage assigned provider queues, active counters, slots, and demo delay simulations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={activeProvider?.id ?? ''}
            onChange={(e) => {
              const p = providers.find((item) => item.id === e.target.value);
              setSelectedProviderId(e.target.value);
              setSlotServiceId(p?.services?.[0]?.id ?? '');
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadProviders()}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {!activeProvider ? (
        <p className="text-sm text-slate-500">No providers assigned to your admin account.</p>
      ) : (
        <>
          {/* Provider Summary */}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Provider Category</p>
              <p className="mt-1 text-sm font-semibold">
                {formatCategoryLabel(activeProvider.category)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{activeProvider.city}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Total Bookings</p>
              <p className="mt-1 text-2xl font-bold">{activeProvider._count?.appointments ?? 0}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Configured Slots</p>
              <p className="mt-1 text-2xl font-bold">{activeProvider._count?.slots ?? 0}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Active Queues</p>
              <p className="mt-1 text-2xl font-bold">{activeProvider.queues?.length ?? 0}</p>
            </div>
          </div>

          {/* Queues Management */}
          <div className="space-y-5">
            {activeProvider.queues?.map((q: any) => {
              const eventChart = [...(q.events ?? [])]
                .reverse()
                .map((ev: any) => ({
                  time: formatTimeOnly(ev.createdAt, health.timezone),
                  wait: ev.updatedWaitMinutes ?? 0
                }));

              return (
                <div
                  key={q.id}
                  className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div>
                      <h2 className="text-base font-semibold">{q.service?.name} Queue</h2>
                      <p className="text-xs text-slate-500">
                        Status: <span className="font-semibold">{q.status}</span> · Active Counters:{' '}
                        <span className="font-semibold">{q.activeCounters}</span> · Avg Duration:{' '}
                        {q.averageServiceMinutes}m · Delay: +{q.delayMinutes}m
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(() => api.serveNext(q.id), 'Called next customer')
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Serve Next
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => api.completeService(q.id),
                            'Completed current service'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <CheckCircle className="h-3.5 w-3.5" />
                        Complete Service
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () =>
                              api.updateQueue(q.id, {
                                activeCounters: Math.max(0, q.activeCounters + 1)
                              }),
                            'Added active counter'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                      >
                        <Users className="h-3.5 w-3.5" />
                        +1 Counter
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () =>
                              api.updateQueue(q.id, {
                                activeCounters: Math.max(0, q.activeCounters - 1)
                              }),
                            'Reduced active counter'
                          )
                        }
                        className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                      >
                        -1 Counter
                      </button>
                    </div>
                  </div>

                  {/* Simulate Unexpected Delay (Demo Mode) */}
                  {activeProvider.isDemo && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                        Simulate Delay:
                      </span>
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={delayMinutes}
                        onChange={(e) => setDelayMinutes(Number(e.target.value))}
                        className="w-20 rounded border border-amber-300 bg-white px-2 py-1 text-xs dark:border-amber-800 dark:bg-slate-900"
                      />
                      <span className="text-xs text-amber-800 dark:text-amber-300">min</span>
                      <input
                        type="text"
                        value={delayReason}
                        onChange={(e) => setDelayReason(e.target.value)}
                        className="min-w-52 flex-1 rounded border border-amber-300 bg-white px-2 py-1 text-xs dark:border-amber-800 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => api.simulateDelay(q.id, { delayMinutes, reason: delayReason }),
                            `Simulated +${delayMinutes}m delay`
                          )
                        }
                        className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        Trigger Delay &amp; Notify
                      </button>
                    </div>
                  )}

                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Active Queue Tokens ({q.entries?.length ?? 0})
                      </p>
                      <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto">
                        {q.entries?.length === 0 ? (
                          <p className="text-xs text-slate-500">Queue is currently empty.</p>
                        ) : (
                          q.entries.map((entry: any) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                            >
                              <div>
                                <span className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                                  {entry.tokenNumber}
                                </span>
                                <span className="ml-2 text-slate-500">
                                  Pos #{entry.position} · {entry.appointment?.bookingReference}
                                </span>
                              </div>
                              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                                {entry.status}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Recent Wait History
                      </p>
                      <div className="mt-2 h-44 w-full">
                        {eventChart.length === 0 ? (
                          <p className="py-12 text-center text-xs text-slate-500">No history yet.</p>
                        ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={eventChart}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                              <YAxis tick={{ fontSize: 10 }} unit="m" />
                              <Tooltip />
                              <Bar dataKey="wait" name="Wait (min)" fill="#0d9488" radius={[3, 3, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Appointment Slot */}
          <form
            onSubmit={handleCreateSlot}
            className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Service
              </label>
              <select
                value={slotServiceId}
                onChange={(e) => setSlotServiceId(e.target.value)}
                className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {activeProvider.services?.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Start in (minutes from now)
              </label>
              <input
                type="number"
                min={15}
                max={2880}
                value={slotStartOffsetMin}
                onChange={(e) => setSlotStartOffsetMin(Number(e.target.value))}
                className="mt-1 w-32 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add 30m Slot
            </button>
          </form>
        </>
      )}
    </div>
  );
}
