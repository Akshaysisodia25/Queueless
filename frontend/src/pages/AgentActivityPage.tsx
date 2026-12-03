import { useEffect, useState } from 'react';
import { Activity, CheckCircle2, Clock, RefreshCw, ShieldAlert, Wrench, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { AgentRunItem } from '../types';
import { formatDateTime } from '../utils/format';

export function AgentActivityPage() {
  const { health } = useAuth();
  const [runs, setRuns] = useState<AgentRunItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadRuns = async () => {
    setLoading(true);
    try {
      const list = await api.listAgentRuns();
      setRuns(list);
      if (list.length > 0 && !selectedRunId) {
        setSelectedRunId(list[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
  }, []);

  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Agent Execution &amp; Audit Log</h1>
          <p className="text-sm text-slate-500">
            Persisted orchestrator runs, specialized agent selections, sanitized tool calls, and
            human approval checkpoints.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadRuns()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Logs
        </button>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Loading execution logs...</p>
      ) : runs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <Activity className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm text-slate-500">
            No persisted agent runs yet. Start a conversation in the AI Assistant tab.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Runs list */}
          <div className="space-y-2 lg:col-span-4">
            {runs.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedRunId(run.id)}
                className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                  selectedRun?.id === run.id
                    ? 'border-teal-500 bg-teal-50/50 dark:border-teal-700 dark:bg-teal-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                    {run.selectedAgent}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {run.status}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs font-medium text-slate-900 dark:text-white">
                  {run.userIntent || 'Assistant Turn'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {run.toolCalls.length} tool(s) · {run.iterationCount} iter · {run.durationMs ?? 0}ms
                  · {formatDateTime(run.startedAt, health.timezone)}
                </p>
              </button>
            ))}
          </div>

          {/* Selected run details */}
          {selectedRun && (
            <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Central Orchestrator Run</h2>
                  <span className="rounded-md bg-teal-50 px-2.5 py-1 font-mono text-xs font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                    {selectedRun.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-medium">User Intent:</span> {selectedRun.userIntent}
                </p>
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
                  <span>Run ID: {selectedRun.id.slice(0, 8)}</span>
                  <span>Iterations: {selectedRun.iterationCount}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    Duration: {selectedRun.durationMs ?? 0}ms
                  </span>
                </div>
                {selectedRun.errorMessage && (
                  <p className="mt-2 rounded bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    Error: {selectedRun.errorMessage}
                  </p>
                )}
              </div>

              {/* Human Approval Checkpoints */}
              {selectedRun.approvalRequests.length > 0 && (
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                    Human-in-the-Loop Approval Checkpoints
                  </h3>
                  <div className="mt-2 space-y-2">
                    {selectedRun.approvalRequests.map((ap) => (
                      <div
                        key={ap.id}
                        className="rounded-md border border-amber-200 bg-amber-50/50 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/30"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{ap.actionType}</span>
                          <span className="font-mono text-[11px]">{ap.status}</span>
                        </div>
                        <p className="mt-1 text-slate-700 dark:text-slate-300">{ap.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tool Execution Steps */}
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  <Wrench className="h-3.5 w-3.5 text-teal-600" />
                  Executed Tools ({selectedRun.toolCalls.length})
                </h3>
                {selectedRun.toolCalls.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No tools were invoked (e.g. clarification request or direct greeting).
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {selectedRun.toolCalls.map((tc) => (
                      <div
                        key={tc.id}
                        className="rounded-md border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {tc.status === 'SUCCESS' ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <XCircle className="h-4 w-4 text-rose-600" />
                            )}
                            <span className="font-semibold">
                              Step {tc.stepIndex}: {tc.agentName}
                            </span>
                            <span className="font-mono text-teal-700 dark:text-teal-300">
                              → {tc.toolName}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500">
                            {tc.status} · {tc.durationMs}ms
                          </span>
                        </div>

                        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase">
                              Sanitized Input
                            </p>
                            <pre className="mt-1 max-h-36 overflow-auto rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                              {JSON.stringify(tc.sanitizedInput, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase">
                              Sanitized Output
                            </p>
                            <pre className="mt-1 max-h-36 overflow-auto rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                              {JSON.stringify(tc.sanitizedOutput, null, 2)}
                            </pre>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
