import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, CalendarCheck, Clock, MapPin, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { AppointmentItem } from '../types';
import { formatCategoryLabel, formatDateTime } from '../utils/format';

const FILTERS = ['ALL', 'UPCOMING', 'COMPLETED', 'CANCELLED', 'RESCHEDULED'] as const;

export function AppointmentsPage() {
  const { health } = useAuth();
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentItem | null>(null);
  const [alternatives, setAlternatives] = useState<any[]>([]);
  const [altLoading, setAltLoading] = useState(false);

  const loadAppointments = async () => {
    setLoading(true);
    try {
      const list = await api.listAppointments();
      setAppointments(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load appointments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAppointments();
  }, []);

  const filtered = appointments.filter((a) => {
    if (filter === 'ALL') return true;
    if (filter === 'UPCOMING') return ['CONFIRMED', 'CHECKED_IN', 'IN_SERVICE'].includes(a.status);
    return a.status === filter;
  });

  const handleCancel = async (id: string) => {
    setError(null);
    try {
      await api.cancelAppointment(id, 'Cancelled from My Appointments');
      await loadAppointments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel appointment');
    }
  };

  const openReschedule = async (appt: AppointmentItem) => {
    setRescheduleTarget(appt);
    setAltLoading(true);
    setAlternatives([]);
    try {
      const res = await api.getAlternatives(appt.id);
      setAlternatives(res.alternatives ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load alternatives');
    } finally {
      setAltLoading(false);
    }
  };

  const handleExecuteReschedule = async (newSlotId: string) => {
    if (!rescheduleTarget) return;
    setError(null);
    try {
      await api.rescheduleAppointment(rescheduleTarget.id, {
        newSlotId,
        reason: 'User selected shorter-wait alternative'
      });
      setRescheduleTarget(null);
      await loadAppointments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reschedule failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Appointments</h1>
          <p className="text-sm text-slate-500">
            Manage upcoming bookings, inspect queue tokens, cancel, or reschedule safely.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                filter === f
                  ? 'bg-teal-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Loading appointments...</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <CalendarCheck className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            No appointments match this filter.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((appt) => {
            const isActive = ['CONFIRMED', 'CHECKED_IN', 'IN_SERVICE'].includes(appt.status);
            return (
              <div
                key={appt.id}
                className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
                        {appt.bookingReference}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {appt.status}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold">{appt.provider.name}</h3>
                    <p className="text-xs text-slate-500">
                      {formatCategoryLabel(appt.provider.category)} · {appt.service.name}
                    </p>
                  </div>
                  {appt.queueEntry && (
                    <span className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 font-mono text-xs font-semibold text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200">
                      {appt.queueEntry.tokenNumber}
                    </span>
                  )}
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {formatDateTime(appt.slot.startTime, health.timezone)}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {appt.provider.address}
                  </p>
                </div>

                {isActive && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <Link
                      to={`/queue/${appt.id}`}
                      className="rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
                    >
                      Track Queue
                    </Link>
                    <button
                      type="button"
                      onClick={() => void openReschedule(appt)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCancel(appt.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                Alternative Slots for {rescheduleTarget.bookingReference}
              </h2>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Replacement slot is secured atomically before releasing your existing booking.
            </p>

            <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
              {altLoading ? (
                <p className="py-6 text-center text-xs text-slate-500">Searching alternatives...</p>
              ) : alternatives.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No alternative slots found right now.
                </p>
              ) : (
                alternatives.map((alt) => (
                  <div
                    key={alt.slotId}
                    className="flex items-center justify-between rounded-md border border-slate-200 p-3 text-xs dark:border-slate-700"
                  >
                    <div>
                      <p className="font-semibold">{alt.providerName}</p>
                      <p className="text-slate-500">
                        {formatDateTime(alt.startTime, health.timezone)} ·{' '}
                        {alt.estimatedWaitMinutes !== null
                          ? `~${alt.estimatedWaitMinutes}m wait`
                          : 'Wait N/A'}
                        {alt.waitSavingsMinutes > 0 && ` (saves ~${alt.waitSavingsMinutes}m)`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleExecuteReschedule(alt.slotId)}
                      className="rounded-md bg-teal-600 px-3 py-1.5 font-medium text-white hover:bg-teal-700"
                    >
                      Confirm Move
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
