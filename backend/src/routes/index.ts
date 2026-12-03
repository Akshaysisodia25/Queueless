import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { adminController } from '../controllers/adminController.js';
import { agentController } from '../controllers/agentController.js';
import { appointmentController } from '../controllers/appointmentController.js';
import { authController } from '../controllers/authController.js';
import { internalController } from '../controllers/internalController.js';
import { notificationController } from '../controllers/notificationController.js';
import { preferenceController } from '../controllers/preferenceController.js';
import { providerController } from '../controllers/providerController.js';
import { queueController } from '../controllers/queueController.js';
import { authenticateJWT, requireInternalSecret, requireRole } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

export const apiRouter = Router();

apiRouter.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      data: {
        status: 'ok',
        demoMode: env.DEMO_MODE,
        llmProvider: env.LLM_PROVIDER,
        llmConfigured:
          env.LLM_PROVIDER === 'ollama' ? Boolean(env.OLLAMA_BASE_URL) : Boolean(env.OPENAI_API_KEY),
        timezone: env.DEFAULT_TIMEZONE,
        timestamp: new Date().toISOString()
      }
    });
  } catch {
    res.status(503).json({
      success: false,
      error: { code: 'DB_UNAVAILABLE', message: 'Database connection unavailable' }
    });
  }
});

// Auth routes
apiRouter.post('/auth/register', authController.register);
apiRouter.post('/auth/login', authController.login);
apiRouter.post('/auth/refresh', authController.refresh);
apiRouter.post('/auth/logout', authController.logout);
apiRouter.get('/auth/me', authenticateJWT, authController.me);

// Agent routes
apiRouter.post('/agent/chat', authenticateJWT, agentController.chat);
apiRouter.get('/agent/conversations', authenticateJWT, agentController.listConversations);
apiRouter.get('/agent/conversations/:id', authenticateJWT, agentController.getConversation);
apiRouter.get('/agent/runs', authenticateJWT, agentController.listRuns);
apiRouter.get('/agent/runs/:id', authenticateJWT, agentController.getRun);
apiRouter.post('/agent/approvals', authenticateJWT, agentController.createApproval);
apiRouter.post('/agent/approvals/:id/approve', authenticateJWT, agentController.approve);
apiRouter.post('/agent/approvals/:id/reject', authenticateJWT, agentController.reject);

// Provider routes (discovery & public slot/queue read)
apiRouter.get('/providers', authenticateJWT, providerController.list);
apiRouter.get('/providers/:id', authenticateJWT, providerController.getById);
apiRouter.get('/providers/:id/slots', authenticateJWT, providerController.getSlots);
apiRouter.get('/providers/:id/queue', authenticateJWT, providerController.getQueue);

// Appointment routes
apiRouter.get('/appointments', authenticateJWT, appointmentController.list);
apiRouter.get('/appointments/:id', authenticateJWT, appointmentController.getById);
apiRouter.post('/appointments/:id/cancel', authenticateJWT, appointmentController.cancel);
apiRouter.get('/appointments/:id/alternatives', authenticateJWT, appointmentController.alternatives);
apiRouter.post('/appointments/:id/reschedule', authenticateJWT, appointmentController.reschedule);

// Queue routes
apiRouter.get('/queue/:appointmentId', authenticateJWT, queueController.getByAppointment);
apiRouter.get('/queue/:appointmentId/history', authenticateJWT, queueController.getHistory);

// Notification routes
apiRouter.get('/notifications', authenticateJWT, notificationController.list);
apiRouter.patch('/notifications/:id/read', authenticateJWT, notificationController.markRead);

// Preference routes
apiRouter.get('/preferences', authenticateJWT, preferenceController.get);
apiRouter.patch('/preferences', authenticateJWT, preferenceController.update);

// Provider admin routes
const adminMiddleware = [
  authenticateJWT,
  requireRole(UserRole.PROVIDER_ADMIN, UserRole.SYSTEM_ADMIN)
];
apiRouter.get('/admin/providers', ...adminMiddleware, adminController.listManagedProviders);
apiRouter.post('/admin/providers', ...adminMiddleware, adminController.createProvider);
apiRouter.post('/admin/slots', ...adminMiddleware, adminController.createSlot);
apiRouter.patch('/admin/queues/:id', ...adminMiddleware, adminController.updateQueue);
apiRouter.post('/admin/queues/:id/serve-next', ...adminMiddleware, adminController.serveNext);
apiRouter.post('/admin/queues/:id/complete-service', ...adminMiddleware, adminController.completeService);
apiRouter.post('/admin/queues/:id/simulate-delay', ...adminMiddleware, adminController.simulateDelay);

// Internal automation endpoints (secured via x-internal-secret for n8n)
apiRouter.post('/internal/monitor-queues', requireInternalSecret, internalController.monitorQueues);
apiRouter.post(
  '/internal/process-notifications',
  requireInternalSecret,
  internalController.processNotifications
);
apiRouter.post(
  '/internal/process-rescheduling',
  requireInternalSecret,
  internalController.processRescheduling
);
