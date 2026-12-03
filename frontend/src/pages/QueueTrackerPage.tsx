import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Clock,
  Info,
  RefreshCw,
  Ticket,
  Users
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { api } from '../services/api';
import { AppointmentItem } from '../types';
import { formatDateTime, formatTimeOnly } from '../utils/format';

export function QueueTrackerPage() {
  const { appointmentId } = useParams<{ appointmentId?: string }>();
  const navigate = useNavigate();
  const { health } = useAuth();
  const { socket, usingPollingFallback } = useSocket();

  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(appointmentId);
  const [queueData, setQueueData] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [alternatives, setAlternatives] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadList = async () => {
    const list = await api.listAppointments();
    const active = list.filter((a: AppointmentItem) =>
      ['CONFIRMED', 'CHECKED_IN', 'IN_SERVICE'].includes(a.status)
    );
    setAppointments(active);
    if (!appointmentId && active.length > 0) {
      setSelectedId(active[0].id);
      navigate(`/queue/${active[0].id}`, { replace: true });
    }
  };

  const loadQueueDetail = async (id: string) => {
    setError(null);
    try {
      const [q, hist, alt] = await Promise.all([
        api.getQueue(id),
        api.getQueueHistory(id),
        api.getAlternatives(id).catch(() => ({ alternatives: [] }))
      ]);
      setQueueData(q);
      setHistory(hist);
      setAlternatives(alt.alternatives ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch queue status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList().finally(() => {
      if (!appointmentId) setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (appointmentId) {
      setSelectedId(appointmentId);
      void loadQueueDetail(appointmentId);
    }
  }, [appointmentId]);

  useEffect(() => {
    if (!selectedId) return;

    if (socket) {
      socket.emit('subscribe:appointment', selectedId);
      const onUpdate = (payload: any) => {
        if (!payload.appointmentId || payload.appointmentId === selectedId) {
          void loadQueueDetail(selectedId);
        }
      };
      socket.on('queue.updated', onUpdate);
      socket.on('appointment.updated', onUpdate);
      return () => {
        socket.off('queue.updated', onUpdate);
        socket.off('appointment.updated', onUpdate);
      };
    }

    // Polling fallback when Socket.IO is unavailable
    const timer = setInterval(() => {
      void loadQueueDetail(selectedId);
    }, 10000);
    return () => clearInterval(timer);
  }, [selectedId, socket, usingPollingFallback]);

  const handleReschedule = async (newSlotId: string) => {
    if (!selectedId) return;
    await api.rescheduleAppointment(selectedId, {
      newSlotId,
      reason: 'Switched from Live Queue Tracker due to shorter wait'
    });
    const list = await api.listAppointments();
    const newest = list[0];
    if (newest) navigate(`/queue/${newest.id}`);
  };

  const chartData = [...history]
    .reverse()
    .map((ev) => ({
      time: formatTimeOnly(ev.createdAt, health.timezone),
      wait: ev.updatedWaitMinutes ?? 0,
      ahead: ev.customersAhead ?? 0
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Live Queue Tracker</h1>
          <p className="text-sm text-slate-500">
            Real-time queue progression, active counter telemetry, and delay recovery options.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {appointments.length > 0 && (
            <select
              value={selectedId ?? ''}
              onChange={(e) => navigate(`/queue/${e.target.value}`)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
            >
              {appointments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bookingReference} — {a.provider.name}
                </option>
              ))}
            </select>
          )}
          {selectedId && (
            <button
              type="button"
              onClick={() => void loadQueueDetail(selectedId)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading live queue...</p>
      ) : !queueData ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No active appointment selected for live tracking.
          </p>
          <Link
            to="/assistant"
            className="mt-2 inline-block text-xs font-medium text-teal-700 underline"
          >
            Book an appointment with the AI Assistant
          </Link>
        </div>
      ) : (
        <>
          {queueData.delayMinutes > 0 && (
            <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">
                  Delay Alert: +{queueData.delayMinutes} minutes reported on this queue
                </p>
                <p className="mt-0.5 text-xs">
                  Check the alternative options below if you prefer to move to a faster slot.
                </p>
              </div>
            </div>
          )}

          {/* Metric Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Queue Token</p>
              <p className="mt-1 flex items-center gap-2 font-mono text-2xl font-bold text-teal-700 dark:text-teal-300">
                <Ticket className="h-5 w-5" />
                {queueData.tokenNumber ?? 'N/A'}
              </p>
              <p className="mt-1 text-xs text-slate-500">Ref: {queueData.bookingReference}</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Queue Position</p>
              <p className="mt-1 text-2xl font-bold">#{queueData.position ?? '-'}</p>
              <p className="mt-1 text-xs text-slate-500">
                {queueData.customersAhead ?? 0} customer(s) ahead
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Estimated Wait Time</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold">
                <Clock className="h-5 w-5 text-teal-600" />
                {queueData.estimatedWaitMinutes !== null
                  ? `~${queueData.estimatedWaitMinutes} min`
                  : 'Unavailable'}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Estimate · Not guaranteed</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Active Counters</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold">
                <Users className="h-5 w-5 text-teal-600" />
                {queueData.activeCounters}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Status: {queueData.queueStatus} · Avg {queueData.averageServiceMinutes}m/visit
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-white p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
            <div>
              <span className="font-medium">Estimation Method:</span> {queueData.note}{' '}
              <span className="text-slate-400">
                (Last updated:{' '}
                {queueData.estimatedAt
                  ? formatDateTime(queueData.estimatedAt, health.timezone)
                  : 'Just now'}
                )
              </span>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Queue Trend Chart */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold">Wait Time Progression</h2>
              <p className="text-xs text-slate-500">Persisted queue estimation events over time</p>
              <div className="mt-4 h-60 w-full">
                {chartData.length === 0 ? (
                  <p className="py-16 text-center text-xs text-slate-500">
                    No queue change events recorded yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} unit="m" />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="wait"
                        name="Est. Wait (min)"
                        stroke="#0d9488"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Alternative Recommendations */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold">Alternative Appointments</h2>
              <p className="text-xs text-slate-500">
                Nearby slots with real-time wait comparison if you want to switch.
              </p>
              <div className="mt-4 space-y-2.5">
                {alternatives.length === 0 ? (
                  <p className="text-xs text-slate-500">No shorter alternatives found right now.</p>
                ) : (
                  alternatives.slice(0, 4).map((alt) => (
                    <div
                      key={alt.slotId}
                      className="flex items-center justify-between rounded-md border border-slate-200 p-3 text-xs dark:border-slate-800"
                    >
                      <div>
                        <p className="font-semibold">{alt.providerName}</p>
                        <p className="text-slate-500">
                          {formatDateTime(alt.startTime, health.timezone)} ·{' '}
                          {alt.estimatedWaitMinutes !== null
                            ? `~${alt.estimatedWaitMinutes}m wait`
                            : 'Wait N/A'}
                          {alt.waitSavingsMinutes > 0 && (
                            <span className="ml-1 font-semibold text-teal-700 dark:text-teal-300">
                              (saves ~{alt.waitSavingsMinutes}m)
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleReschedule(alt.slotId)}
                        className="inline-flex items-center gap-1 rounded-md border border-teal-600 px-2.5 py-1 font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-300"
                      >
                        <ArrowRightLeft className="h-3 w-3" />
                        Switch
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
