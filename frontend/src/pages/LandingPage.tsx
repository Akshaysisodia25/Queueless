import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Bot,
  Building2,
  Car,
  CheckCircle2,
  Clock,
  FlaskConical,
  Landmark,
  Scissors,
  ShieldCheck,
  Stethoscope
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const CATEGORIES = [
  { name: 'Hospitals & Clinics', desc: 'Outpatient specialists & dermatology', icon: Stethoscope },
  { name: 'Diagnostic Labs', desc: 'Blood panels, scans & morning slots', icon: FlaskConical },
  { name: 'Bank Branches', desc: 'KYC updates, lockers & loan desks', icon: Landmark },
  { name: 'Government Offices', desc: 'Aadhaar, passport & citizen seva', icon: Building2 },
  { name: 'Salons & Grooming', desc: 'Styled appointments with live wait', icon: Scissors },
  { name: 'Vehicle Service Centres', desc: 'Periodic servicing & inspection bays', icon: Car }
];

const AGENT_PIPELINE = [
  {
    step: '01',
    title: 'Understand & Discover',
    desc: 'Service Discovery Agent extracts intent, location, and constraints, then queries Google Places or the local directory.'
  },
  {
    step: '02',
    title: 'Rank by Real Wait Time',
    desc: 'Availability Agent retrieves live slots and queue counts, ranking options by wait time (50%), distance (25%), timing (15%), and rating (10%).'
  },
  {
    step: '03',
    title: 'Human Approval & Booking',
    desc: 'Booking Agent creates an expiring confirmation request. No booking executes without your explicit approval.'
  },
  {
    step: '04',
    title: 'Monitor & Reschedule',
    desc: 'Queue Monitoring & Notification Agents track delays in the background and propose or execute safe reschedules.'
  }
];

export function LandingPage() {
  const { user, health } = useAuth();

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-600 text-xs font-bold text-white">
              QL
            </span>
            <div>
              <span className="text-base font-semibold tracking-tight">QueueLess AI</span>
              {health.demoMode && (
                <span className="ml-2 rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-700 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-300">
                  Demo Mode
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/assistant"
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
              >
                Open AI Assistant <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="border-b border-slate-200 bg-slate-50/70 py-16 sm:py-24 dark:border-slate-800 dark:bg-slate-900/40">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold tracking-widest text-teal-700 uppercase dark:text-teal-400">
                Less Waiting. More Living.
              </p>
              <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
                An Agentic AI-Powered Smart Queue Management System
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-slate-600 dark:text-slate-300">
                Unpredictable waiting rooms waste hours at clinics, diagnostic labs, banks, and
                citizen centres. QueueLess AI coordinates five specialized backend agents to
                discover nearby providers, compare live queue wait times, book after your explicit
                approval, monitor delays continuously, and reschedule safely when queues slow down.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to={user ? '/assistant' : '/register'}
                  className="inline-flex items-center gap-2 rounded-md bg-teal-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-700"
                >
                  Find an Appointment <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Try Demo Account
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* How the Multi-Agent System Works */}
        <section className="border-b border-slate-200 py-16 dark:border-slate-800">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                How the Multi-Agent Orchestrator Works
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Unlike a static FAQ chatbot, QueueLess AI runs a bounded tool-calling loop with
                server-side validation, persistent approval checkpoints, and real database transactions.
              </p>
            </div>

            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {AGENT_PIPELINE.map((item) => (
                <div
                  key={item.step}
                  className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="font-mono text-xs font-semibold text-teal-600 dark:text-teal-400">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Supported Service Categories */}
        <section className="border-b border-slate-200 bg-slate-50/50 py-16 dark:border-slate-800 dark:bg-slate-900/20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Supported Service Categories
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Seeded Bengaluru demo directory across six everyday service domains.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                return (
                  <div
                    key={cat.name}
                    className="flex items-start gap-3.5 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="rounded-md bg-teal-50 p-2 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {cat.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{cat.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Key Guarantees */}
        <section className="py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Engineered for Reliability &amp; Accountability
            </h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-5 dark:border-slate-800">
                <ShieldCheck className="h-5 w-5 text-teal-600" />
                <h3 className="mt-3 text-sm font-semibold">Human-in-the-Loop Approvals</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Bookings and out-of-policy reschedules require expiring server-verified approvals.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-5 dark:border-slate-800">
                <Clock className="h-5 w-5 text-teal-600" />
                <h3 className="mt-3 text-sm font-semibold">Real-Time Socket.IO &amp; n8n</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Background queue monitoring runs even when your browser is closed and pushes live updates.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-5 dark:border-slate-800">
                <Bot className="h-5 w-5 text-teal-600" />
                <h3 className="mt-3 text-sm font-semibold">Auditable Agent Execution</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Every tool call, duration, sanitized parameter, and decision branch is persisted for inspection.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 py-8 dark:border-slate-800">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-teal-600" />
            <span>QueueLess AI — Less Waiting. More Living.</span>
          </div>
          <div className="flex items-center gap-4">
            <BellRing className="h-3.5 w-3.5" />
            <span>Timezone: Asia/Kolkata · Academic Production Project</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
