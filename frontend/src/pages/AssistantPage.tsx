import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Star,
  Ticket,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { api } from '../services/api';
import {
  ConfirmedBookingCard,
  ConversationSummary,
  MessageItem,
  PendingApprovalCard,
  RankedOption,
  ToolTraceItem
} from '../types';
import { formatDateTime } from '../utils/format';

const SUGGESTED_PROMPTS = [
  'Find a dermatologist near me with minimum waiting time.',
  'Book a diagnostic test tomorrow morning.',
  'Find the nearest bank with an available appointment.',
  'Check my current queue position.',
  'Find an alternative appointment with a shorter wait.'
];

export function AssistantPage() {
  const { user, health } = useAuth();
  const { socket } = useSocket();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState('');
  const [locationLabel, setLocationLabel] = useState(
    user?.preference?.preferredLocation || 'Indiranagar, Bengaluru'
  );
  const [coords, setCoords] = useState<{ latitude?: number; longitude?: number }>({
    latitude: user?.preference?.latitude ?? undefined,
    longitude: user?.preference?.longitude ?? undefined
  });

  const [sending, setSending] = useState(false);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveEvents, setLiveEvents] = useState<
    Array<{ agent: string; tool?: string; status: string; timestamp: string }>
  >([]);
  const [activeApprovalBusy, setActiveApprovalBusy] = useState<string | null>(null);
  const [resolvedApprovals, setResolvedApprovals] = useState<Record<string, 'APPROVED' | 'REJECTED'>>({});
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = async () => {
    try {
      const list = await api.listConversations();
      setConversations(list);
    } catch {
      // ignore
    }
  };

  const loadConversationDetail = async (id: string) => {
    try {
      const conv = await api.getConversation(id);
      setActiveConversationId(conv.id);
      setMessages(conv.messages ?? []);
      const approvalMap: Record<string, 'APPROVED' | 'REJECTED'> = {};
      for (const a of conv.approvalRequests ?? []) {
        if (a.status === 'CONSUMED' || a.status === 'APPROVED') approvalMap[a.id] = 'APPROVED';
        if (a.status === 'REJECTED') approvalMap[a.id] = 'REJECTED';
      }
      setResolvedApprovals(approvalMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversation');
    }
  };

  useEffect(() => {
    void loadConversations();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    if (!socket) return;
    const handleAgentRun = (ev: any) => {
      setLiveEvents((prev) => [
        ...prev.slice(-14),
        {
          agent: ev.selectedAgent ?? 'Orchestrator',
          tool: ev.latestTool?.toolName,
          status: ev.latestTool?.status ?? ev.status,
          timestamp: new Date().toLocaleTimeString()
        }
      ]);
    };
    socket.on('agent.run.updated', handleAgentRun);
    return () => {
      socket.off('agent.run.updated', handleAgentRun);
    };
  }, [socket]);

  const handleUseGPS = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setLocationLabel(
          `GPS (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
        );
      },
      () => {
        setError('Location permission denied. You can still type an area name like Indiranagar.');
      }
    );
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;

    setError(null);
    setLastFailedMessage(null);
    if (!textToSend) setInput('');
    setLiveEvents([]);

    const optimisticUserMsg: MessageItem = {
      id: `temp-${Date.now()}`,
      role: 'USER',
      content,
      createdAt: new Date().toISOString()
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setSending(true);

    try {
      const res = await api.chat({
        conversationId: activeConversationId,
        message: content,
        location: {
          label: locationLabel,
          latitude: coords.latitude,
          longitude: coords.longitude
        }
      });

      setActiveConversationId(res.conversationId);
      const assistantMsg: MessageItem = {
        id: `run-${res.agentRunId}`,
        role: 'ASSISTANT',
        content: res.reply,
        createdAt: new Date().toISOString(),
        metadata: {
          agentRunId: res.agentRunId,
          status: res.status,
          toolTrace: res.toolTrace,
          cards: res.cards
        }
      };
      setMessages((prev) => [...prev, assistantMsg]);
      void loadConversations();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent request failed';
      setError(msg);
      setLastFailedMessage(content);
    } finally {
      setSending(false);
    }
  };

  const handleRequestOptionApproval = async (opt: RankedOption) => {
    setError(null);
    try {
      const approval = await api.createApproval({
        conversationId: activeConversationId,
        providerId: opt.providerId,
        serviceId: opt.serviceId,
        slotId: opt.slotId,
        actionType: 'BOOK_APPOINTMENT'
      });

      const pendingCard: PendingApprovalCard = {
        approvalRequestId: approval.id,
        status: approval.status,
        expiresAt: approval.expiresAt,
        summary: approval.summary,
        providerName: opt.providerName,
        serviceName: opt.serviceName,
        slotStartTime: opt.startTime
      };

      setMessages((prev) => [
        ...prev,
        {
          id: `approval-msg-${approval.id}`,
          role: 'ASSISTANT',
          content: `Please review and confirm your booking at ${opt.providerName} (${opt.serviceName}) for ${formatDateTime(opt.startTime, health.timezone)}.`,
          createdAt: new Date().toISOString(),
          metadata: { cards: { pendingApproval: pendingCard } }
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create approval request');
    }
  };

  const handleApprove = async (approvalId: string) => {
    setActiveApprovalBusy(approvalId);
    setError(null);
    try {
      const outcome = await api.approveRequest(approvalId);
      setResolvedApprovals((prev) => ({ ...prev, [approvalId]: 'APPROVED' }));
      const booking = outcome.result as ConfirmedBookingCard;
      setMessages((prev) => [
        ...prev,
        {
          id: `confirmed-${approvalId}`,
          role: 'ASSISTANT',
          content: `Appointment confirmed! Reference: ${booking.bookingReference}${booking.tokenNumber ? `, Queue Token: ${booking.tokenNumber}` : ''}.`,
          createdAt: new Date().toISOString(),
          metadata: { cards: { confirmedBooking: booking } }
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval execution failed');
    } finally {
      setActiveApprovalBusy(null);
    }
  };

  const handleReject = async (approvalId: string) => {
    setActiveApprovalBusy(approvalId);
    setError(null);
    try {
      await api.rejectRequest(approvalId);
      setResolvedApprovals((prev) => ({ ...prev, [approvalId]: 'REJECTED' }));
      setMessages((prev) => [
        ...prev,
        {
          id: `rejected-${approvalId}`,
          role: 'ASSISTANT',
          content: 'Booking request cancelled. No appointment was booked.',
          createdAt: new Date().toISOString()
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject approval');
    } finally {
      setActiveApprovalBusy(null);
    }
  };

  const startNewConversation = () => {
    setActiveConversationId(undefined);
    setMessages([]);
    setLiveEvents([]);
    setError(null);
  };

  // Extract latest tool trace from messages for the side activity panel
  const latestAssistantTrace: ToolTraceItem[] =
    [...messages]
      .reverse()
      .find((m) => m.role === 'ASSISTANT' && m.metadata?.toolTrace?.length)?.metadata?.toolTrace ??
    [];

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Conversation Sidebar */}
      <aside className="rounded-lg border border-slate-200 bg-white p-3 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={startNewConversation}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Conversation
        </button>

        <div className="mt-4">
          <p className="px-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Recent Sessions
          </p>
          <div className="mt-2 space-y-1 max-h-[420px] overflow-y-auto">
            {conversations.length === 0 ? (
              <p className="px-2 py-3 text-xs text-slate-500">No conversations yet.</p>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => loadConversationDetail(conv.id)}
                  className={`w-full rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                    activeConversationId === conv.id
                      ? 'bg-teal-50 font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <p className="truncate">{conv.title}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {formatDateTime(conv.updatedAt, health.timezone)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Main Chat Panel */}
      <section className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
        {/* Location Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-teal-600" />
            <span className="text-sm font-semibold">QueueLess Orchestrator</span>
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={locationLabel}
              onChange={(e) => {
                setLocationLabel(e.target.value);
                setCoords({});
              }}
              placeholder="Area or city"
              className="w-40 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 focus:border-teal-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
            <button
              type="button"
              onClick={handleUseGPS}
              title="Use browser GPS location"
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Crosshair className="h-3 w-3" />
              GPS
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 min-h-[430px] max-h-[600px]">
          {messages.length === 0 && (
            <div className="py-6">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Tell me what service you need and your preferred wait time or area.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                The orchestrator coordinates Discovery, Availability, Booking, Monitoring, and
                Rescheduling agents using real database tools.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-teal-700"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              className={`flex flex-col ${msg.role === 'USER' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'USER'
                    ? 'bg-teal-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>

              {/* Ranked Comparison Cards */}
              {msg.metadata?.cards?.rankedOptions && msg.metadata.cards.rankedOptions.length > 0 && (
                <div className="mt-2.5 w-full space-y-2">
                  <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    Compared Appointment Options (Ranked by Wait, Distance, Time &amp; Rating)
                  </p>
                  {msg.metadata.cards.rankedOptions.map((opt, idx) => (
                    <div
                      key={`${opt.slotId}-${idx}`}
                      className="rounded-md border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                              #{idx + 1} · Score {opt.score}
                            </span>
                            {opt.isDemo && (
                              <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500">
                                Demo Data
                              </span>
                            )}
                          </div>
                          <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                            {opt.providerName}
                          </h4>
                          <p className="text-xs text-slate-500">{opt.serviceName} · {opt.address}</p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleRequestOptionApproval(opt)}
                          className="rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
                        >
                          Select &amp; Request Confirmation
                        </button>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-300">
                          <Clock className="h-3.5 w-3.5" />
                          {opt.estimatedWaitMinutes !== null
                            ? `~${opt.estimatedWaitMinutes} min est. wait`
                            : 'Wait N/A'}
                        </span>
                        {opt.distanceKm !== null && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {opt.distanceKm} km
                          </span>
                        )}
                        {opt.rating !== null && (
                          <span className="inline-flex items-center gap-1">
                            <Star className="h-3.5 w-3.5 text-amber-500" />
                            {opt.rating}
                          </span>
                        )}
                        <span>Slot: {formatDateTime(opt.startTime, health.timezone)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Provider Discovery Cards (when no ranked options yet) */}
              {!msg.metadata?.cards?.rankedOptions?.length &&
                msg.metadata?.cards?.providers &&
                msg.metadata.cards.providers.length > 0 && (
                  <div className="mt-2.5 w-full space-y-2">
                    {msg.metadata.cards.providers.slice(0, 4).map((p: any) => (
                      <div
                        key={p.id}
                        className="rounded-md border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {p.capabilities?.supportsBooking ? 'Bookable' : 'Discovery Only'}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-500">{p.address}</p>
                      </div>
                    ))}
                  </div>
                )}

              {/* Pending Approval Card */}
              {msg.metadata?.cards?.pendingApproval && (
                <div className="mt-2.5 w-full rounded-md border border-amber-300 bg-amber-50/70 p-3.5 dark:border-amber-800 dark:bg-amber-950/30">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Human-in-the-Loop Confirmation Required
                  </p>
                  <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                    {msg.metadata.cards.pendingApproval.summary}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                    Expires: {formatDateTime(msg.metadata.cards.pendingApproval.expiresAt, health.timezone)}
                  </p>
                  {resolvedApprovals[msg.metadata.cards.pendingApproval.approvalRequestId] ? (
                    <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Status: {resolvedApprovals[msg.metadata.cards.pendingApproval.approvalRequestId]}
                    </p>
                  ) : (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={
                          activeApprovalBusy === msg.metadata.cards.pendingApproval.approvalRequestId
                        }
                        onClick={() =>
                          void handleApprove(msg.metadata!.cards!.pendingApproval!.approvalRequestId)
                        }
                        className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve &amp; Execute
                      </button>
                      <button
                        type="button"
                        disabled={
                          activeApprovalBusy === msg.metadata.cards.pendingApproval.approvalRequestId
                        }
                        onClick={() =>
                          void handleReject(msg.metadata!.cards!.pendingApproval!.approvalRequestId)
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Confirmed Booking Card */}
              {msg.metadata?.cards?.confirmedBooking && (
                <div className="mt-2.5 w-full rounded-md border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      Confirmed Appointment
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                      {msg.metadata.cards.confirmedBooking.bookingReference}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs text-emerald-900 dark:text-emerald-200">
                    {msg.metadata.cards.confirmedBooking.tokenNumber && (
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Ticket className="h-3.5 w-3.5" />
                        Token: {msg.metadata.cards.confirmedBooking.tokenNumber}
                      </span>
                    )}
                    {msg.metadata.cards.confirmedBooking.queuePosition !== null && (
                      <span>Position: #{msg.metadata.cards.confirmedBooking.queuePosition}</span>
                    )}
                    {msg.metadata.cards.confirmedBooking.estimatedWaitMinutes !== null && (
                      <span>Est. Wait: ~{msg.metadata.cards.confirmedBooking.estimatedWaitMinutes}m</span>
                    )}
                  </div>
                  <Link
                    to={`/queue/${msg.metadata.cards.confirmedBooking.appointmentId}`}
                    className="mt-2.5 inline-block text-xs font-medium text-teal-700 underline dark:text-teal-300"
                  >
                    Open Live Queue Tracker →
                  </Link>
                </div>
              )}
            </motion.div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              Orchestrator is planning &amp; invoking specialized agent tools...
            </div>
          )}

          {error && (
            <div className="flex items-start justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              {lastFailedMessage && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedMessage)}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-rose-300 bg-white px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-slate-200 p-3 dark:border-slate-800"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask e.g. 'I need a dermatologist today in Bengaluru with low wait'..."
              className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </div>
        </form>
      </section>

      {/* Real-Time Agent Activity Panel */}
      <aside className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-teal-600" />
            <h2 className="text-sm font-semibold">Agent Activity</h2>
          </div>
          <Link to="/agent-activity" className="text-xs text-teal-700 hover:underline dark:text-teal-400">
            Full Log
          </Link>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Real tool calls &amp; agent handoffs from the backend orchestrator.
        </p>

        {liveEvents.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-400 uppercase">Live Stream</p>
            {liveEvents.map((ev, i) => (
              <div
                key={i}
                className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{ev.agent}</span>
                  <span className="font-mono text-[10px] text-teal-700 dark:text-teal-300">
                    {ev.status}
                  </span>
                </div>
                {ev.tool && <p className="font-mono text-[11px] text-slate-500">{ev.tool}</p>}
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 space-y-2">
          <p className="text-[11px] font-semibold text-slate-400 uppercase">Last Run Tool Trace</p>
          {latestAssistantTrace.length === 0 ? (
            <p className="text-xs text-slate-500">
              Send a message to observe live orchestrator tool selections and execution times.
            </p>
          ) : (
            latestAssistantTrace.map((t) => (
              <div
                key={t.stepIndex}
                className="rounded-md border border-slate-200 p-2.5 text-xs dark:border-slate-800"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {t.stepIndex}. {t.agentName}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      t.status === 'SUCCESS'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                    }`}
                  >
                    {t.status} · {t.durationMs}ms
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-teal-700 dark:text-teal-400">
                  {t.toolName}()
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">{t.summary}</p>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
