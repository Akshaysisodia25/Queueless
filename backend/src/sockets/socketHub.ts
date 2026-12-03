import { Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { UserRole } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AccessTokenPayload } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';

interface SocketUser {
  id: string;
  email: string;
  role: UserRole;
}

interface AuthedSocket extends Socket {
  data: {
    user?: SocketUser;
  };
}

class SocketHub {
  private io: Server | null = null;

  init(httpServer: HttpServer): Server {
    const allowedOrigins = env.FRONTEND_URL.split(',').map((s) => s.trim());
    this.io = new Server(httpServer, {
      cors: {
        origin: allowedOrigins,
        credentials: true
      }
    });

    this.io.use(async (socket: AuthedSocket, next) => {
      try {
        const rawToken =
          (socket.handshake.auth?.token as string | undefined) ||
          socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

        if (!rawToken) {
          return next(new Error('Authentication token required'));
        }

        const decoded = jwt.verify(rawToken, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
        if (!decoded || decoded.type !== 'access' || !decoded.sub) {
          return next(new Error('Invalid authentication token'));
        }

        const user = await prisma.user.findUnique({
          where: { id: decoded.sub },
          select: { id: true, email: true, role: true }
        });

        if (!user) {
          return next(new Error('User not found'));
        }

        socket.data.user = user;
        next();
      } catch {
        next(new Error('Unauthorized socket connection'));
      }
    });

    this.io.on('connection', (socket: AuthedSocket) => {
      const user = socket.data.user;
      if (!user) {
        socket.disconnect(true);
        return;
      }

      socket.join(`user:${user.id}`);

      socket.on('subscribe:appointment', async (appointmentId: string, ack?: (res: unknown) => void) => {
        try {
          if (!appointmentId || typeof appointmentId !== 'string') {
            ack?.({ ok: false, error: 'INVALID_APPOINTMENT_ID' });
            return;
          }
          const appt = await prisma.appointment.findUnique({
            where: { id: appointmentId },
            include: { provider: { select: { adminUserId: true } } }
          });

          if (!appt) {
            socket.emit('subscription.error', { code: 'NOT_FOUND', resource: appointmentId });
            ack?.({ ok: false, error: 'NOT_FOUND' });
            return;
          }

          const isOwner = appt.userId === user.id;
          const isProviderAdmin =
            user.role === UserRole.PROVIDER_ADMIN && appt.provider.adminUserId === user.id;
          const isSysAdmin = user.role === UserRole.SYSTEM_ADMIN;

          if (!isOwner && !isProviderAdmin && !isSysAdmin) {
            socket.emit('subscription.error', {
              code: 'FORBIDDEN',
              message: 'Not authorized to subscribe to this appointment'
            });
            ack?.({ ok: false, error: 'FORBIDDEN' });
            return;
          }

          socket.join(`appointment:${appointmentId}`);
          ack?.({ ok: true, room: `appointment:${appointmentId}` });
        } catch (err) {
          logger.warn('Failed appointment socket subscription', {
            error: err instanceof Error ? err.message : String(err)
          });
          ack?.({ ok: false, error: 'INTERNAL_ERROR' });
        }
      });

      socket.on('subscribe:provider', async (providerId: string, ack?: (res: unknown) => void) => {
        try {
          if (!providerId || typeof providerId !== 'string') {
            ack?.({ ok: false, error: 'INVALID_PROVIDER_ID' });
            return;
          }
          const provider = await prisma.provider.findUnique({
            where: { id: providerId },
            select: { id: true, adminUserId: true }
          });

          if (!provider) {
            ack?.({ ok: false, error: 'NOT_FOUND' });
            return;
          }

          const isAssignedAdmin =
            (user.role === UserRole.PROVIDER_ADMIN && provider.adminUserId === user.id) ||
            user.role === UserRole.SYSTEM_ADMIN;

          if (!isAssignedAdmin) {
            socket.emit('subscription.error', {
              code: 'FORBIDDEN',
              message: 'Provider admin access required for provider room'
            });
            ack?.({ ok: false, error: 'FORBIDDEN' });
            return;
          }

          socket.join(`provider:${providerId}`);
          ack?.({ ok: true, room: `provider:${providerId}` });
        } catch {
          ack?.({ ok: false, error: 'INTERNAL_ERROR' });
        }
      });
    });

    return this.io;
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.io?.to(`user:${userId}`).emit(event, payload);
  }

  emitToAppointment(appointmentId: string, event: string, payload: unknown): void {
    this.io?.to(`appointment:${appointmentId}`).emit(event, payload);
  }

  emitToProvider(providerId: string, event: string, payload: unknown): void {
    this.io?.to(`provider:${providerId}`).emit(event, payload);
  }
}

export const socketHub = new SocketHub();
