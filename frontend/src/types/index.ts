export type UserRole = 'USER' | 'PROVIDER_ADMIN' | 'SYSTEM_ADMIN';

export interface UserPreference {
  id: string;
  preferredLocation: string;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  maximumDistance: number;
  maximumWaitingTime: number;
  telegramChatId: string | null;
  autoRescheduleEnabled: boolean;
  notificationPreferences: {
    inApp?: boolean;
    email?: boolean;
    telegram?: boolean;
    reminderMinutesBefore?: number;
    delayThresholdMinutes?: number;
    turnAlertAheadCount?: number;
  };
  reschedulingConstraints: {
    maxDistanceKm?: number;
    sameProviderOnly?: boolean;
    minWaitImprovementMinutes?: number;
    preferredTimeWindow?: string;
  };
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  preference?: UserPreference | null;
}

export interface ToolTraceItem {
  stepIndex: number;
  agentName: string;
  toolName: string;
  status: 'SUCCESS' | 'FAILED' | 'TIMEOUT' | 'REJECTED';
  durationMs: number;
  summary: string;
}

export interface RankedOption {
  providerId: string;
  providerName: string;
  address: string;
  isDemo: boolean;
  serviceId: string;
  serviceName: string;
  slotId: string;
  startTime: string;
  endTime: string;
  remainingCapacity: number;
  distanceKm: number | null;
  rating: number | null;
  estimatedWaitMinutes: number | null;
  waitNote: string;
  score: number;
  explanation: string;
}

export interface PendingApprovalCard {
  approvalRequestId: string;
  status: string;
  expiresAt: string;
  summary: string;
  providerName?: string;
  serviceName?: string;
  slotStartTime?: string;
}

export interface ConfirmedBookingCard {
  appointmentId: string;
  bookingReference: string;
  tokenNumber: string | null;
  queuePosition: number | null;
  estimatedWaitMinutes: number | null;
  status: string;
}

export interface MessageItem {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL';
  content: string;
  createdAt: string;
  metadata?: {
    agentRunId?: string;
    status?: string;
    toolTrace?: ToolTraceItem[];
    cards?: {
      providers?: any[];
      rankedOptions?: RankedOption[];
      pendingApproval?: PendingApprovalCard;
      confirmedBooking?: ConfirmedBookingCard;
      queueStatus?: any;
      alternatives?: any[];
    };
  };
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
  messages?: MessageItem[];
}

export interface AppointmentItem {
  id: string;
  bookingReference: string;
  status: string;
  notes?: string | null;
  createdAt: string;
  provider: {
    id: string;
    name: string;
    category: string;
    address: string;
    isDemo: boolean;
  };
  service: {
    id: string;
    name: string;
    averageDurationMinutes: number;
  };
  slot: {
    id: string;
    startTime: string;
    endTime: string;
  };
  queueEntry?: {
    id: string;
    tokenNumber: string;
    status: string;
    position: number;
    estimatedWaitMinutes: number | null;
    queue: {
      id: string;
      activeCounters: number;
      status: string;
      delayMinutes: number;
      lastUpdatedAt: string;
    };
  } | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  content: string;
  channel: string;
  deliveryStatus: string;
  readAt: string | null;
  appointmentId: string | null;
  createdAt: string;
}

export interface AgentRunItem {
  id: string;
  conversationId: string;
  status: string;
  selectedAgent: string;
  userIntent: string | null;
  summary: string | null;
  iterationCount: number;
  errorMessage: string | null;
  durationMs: number | null;
  startedAt: string;
  completedAt: string | null;
  toolCalls: Array<{
    id: string;
    agentName: string;
    toolName: string;
    sanitizedInput: unknown;
    sanitizedOutput: unknown;
    status: string;
    errorMessage: string | null;
    durationMs: number;
    stepIndex: number;
    createdAt: string;
  }>;
  approvalRequests: Array<{
    id: string;
    actionType: string;
    status: string;
    summary: string;
    expiresAt: string;
    decidedAt: string | null;
  }>;
}
