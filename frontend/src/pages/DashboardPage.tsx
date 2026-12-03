import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarCheck,
  Check,
  Clock,
  RefreshCw,
  Ticket
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { api } from '../services/api';
import { AgentRunItem, AppointmentItem, NotificationItem } from '../types';
import { formatDateTime } from '../utils/format';

export function DashboardPage() {
  const { health } = useAuth();
  const { socket } = useSocket();
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [runs, setRuns] = useState<AgentRunItem[]>([]);
  const [alternativesByAppt, setAlternativesByAppt] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const [appts, notifs, agentRuns] = await Promise.all([
        api.listAppointments(),
        api.listNotifications(),
        api.listAgentRuns()
      ]);
      setAppointments(appts);
      setNotifications(notifs);
      setRuns(agentRuns.slice(0, 5));

      const activeDelayed = appts.filter(
        (a: AppointmentItem) =>
          (a.status === 'CONFIRMED' || a.status === 'CHECKED_IN') &&
          (a.queueEntry?.queue?.delayMinutes ?? 0) > 0
      );
      for (const a of activeDelayed.slice(0, 2)) {
        try {
          const alt = await api.getAlternatives(a.id);
          if (alt?.alternatives?.length) {
            setAlternativesByAppt((prev) => ({ ...prev, [a.id]: alt.alternatives.slice(0, 2) }));
          }
        } catch {
          // ignore
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => void loadData();
    socket.on('queue.updated', refresh);
    socket.on('appointment.created', refresh);
    socket.on('appointment.updated', refresh);
    socket.on('notification.created', refresh);
    return () => {
      socket.off('queue.updated', refresh);
      socket.off('appointment.created', refresh);
      socket.off('appointment.updated', refresh);
      socket.off('notification.created', refresh);
    };
  }, [socket]);

  const markRead = async (id: string) => {
    await api.markNotificationRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
    );
  };

  const upcoming = appointments.filter((a) =>
    ['CONFIRMED', 'CHECKED_IN', 'IN_SERVICE'].includes(a.status)
  );

  if (loading) {
    return <p className="py-10 text-center text-sm text-slate-500">Loading dashboard...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500">
            Real-time overview of your appointments, queue positions, alerts, and agent runs.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link
            to="/assistant"
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
          >
            Find Appointment <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Upcoming Appointments */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-teal-600" />
                <h2 className="text-base font-semibold">Upcoming Appointments</h2>
              </div>
              <Link to="/appointments" className="text-xs text-teal-700 hover:underline dark:text-teal-400">
                View all ({appointments.length})
              </Link>
            </div>

            {upcoming.length === 0 ? (
              <div className="mt-4 rounded-md border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No upcoming appointments scheduled.
                </p>
                <Link
                  to="/assistant"
                  className="mt-2 inline-block text-xs font-medium text-teal-700 underline dark:text-teal-400"
                >
                  Ask the AI Assistant to discover nearby slots
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {upcoming.map((appt) => (
                  <div
                    key={appt.id}
                    className="rounded-md border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
                            {appt.bookingReference}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {appt.status}
                          </span>
                          {appt.provider.isDemo && (
                            <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500">
                              Demo
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 text-sm font-semibold">{appt.provider.name}</h3>
                        <p className="text-xs text-slate-500">
                          {appt.service.name} · {formatDateTime(appt.slot.startTime, health.timezone)}
                        </p>
                      </div>

                      <Link
                        to={`/queue/${appt.id}`}
                        className="rounded-md bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300"
                      >
                        Live Tracker →
                      </Link>
                    </div>

                    {appt.queueEntry && (
                      <div className="mt-3 flex flex-wrap gap-4 border-t border-slate-100 pt-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Ticket className="h-3.5 w-3.5 text-teal-600" />
                          Token: {appt.queueEntry.tokenNumber}
                        </span>
                        <span>Position: #{appt.queueEntry.position}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-teal-600" />
                          Est. Wait:{' '}
                          {appt.queueEntry.estimatedWaitMinutes !== null
                            ? `~${appt.queueEntry.estimatedWaitMinutes}m`
                            : 'Unavailable'}
                        </span>
                        {appt.queueEntry.queue.delayMinutes > 0 && (
                          <span className="font-medium text-amber-700 dark:text-amber-400">
                            +{appt.queueEntry.queue.delayMinutes}m delay reported
                          </span>
                        )}
                      </div>
                    )}

                    {alternativesByAppt[appt.id] && (
                      <div className="mt-3 rounded border border-amber-200 bg-amber-50/70 p-2.5 text-xs dark:border-amber-900 dark:bg-amber-950/30">
                        <p className="font-semibold text-amber-900 dark:text-amber-200">
                          Rescheduling Recommendations (Shorter Wait Available)
                        </p>
                        <div className="mt-1 space-y-1">
                          {alternativesByAppt[appt.id].map((alt) => (
                            <div key={alt.slotId} className="flex items-center justify-between">
                              <span>
                                {alt.providerName} · ~{alt.estimatedWaitMinutes}m wait (saves{' '}
                                {alt.waitSavingsMinutes}m)
                              </span>
                              <Link
                                to={`/queue/${appt.id}`}
                                className="font-medium text-teal-700 underline dark:text-teal-300"
                              >
                                Review
                              </Link>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Agent Activity */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-teal-600" />
                <h2 className="text-base font-semibold">Recent Agent Activity</h2>
              </div>
              <Link to="/agent-activity" className="text-xs text-teal-700 hover:underline dark:text-teal-400">
                Inspect runs
              </Link>
            </div>
            {runs.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No agent runs recorded yet.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {runs.map((run) => (
                  <div key={run.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0 pr-3">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {run.userIntent || run.selectedAgent}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {run.selectedAgent} · {run.toolCalls.length} tool(s) ·{' '}
                        {run.durationMs ?? 0}ms
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {run.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Notifications Panel */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-teal-600" />
            <h2 className="text-base font-semibold">Notifications</h2>
          </div>
          {notifications.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No notifications yet.</p>
          ) : (
            <div className="mt-4 space-y-2.5 max-h-[520px] overflow-y-auto">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-md border p-3 text-xs ${
                    n.readAt
                      ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      : 'border-teal-200 bg-teal-50/50 dark:border-teal-900 dark:bg-teal-950/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                    {!n.readAt && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-teal-700 hover:bg-teal-100 dark:text-teal-300"
                      >
                        <Check className="h-3 w-3" /> Read
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{n.content}</p>
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    {n.channel} · {formatDateTime(n.createdAt, health.timezone)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
