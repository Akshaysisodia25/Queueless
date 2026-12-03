import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';
import { hashToken } from '../utils/sanitizer.js';
import { resolveLocationCoordinates } from '../utils/geo.js';

interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: 'refresh';
}

const ACCESS_EXPIRES_IN = '30m';
const REFRESH_EXPIRES_IN = '7d';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class AuthService {
  private signTokens(user: { id: string; email: string; role: UserRole }) {
    const accessToken = jwt.sign(
      { sub: user.id, email: user.email, role: user.role, type: 'access' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: ACCESS_EXPIRES_IN }
    );

    const jti = crypto.randomUUID();
    const refreshToken = jwt.sign(
      { sub: user.id, jti, type: 'refresh' },
      env.JWT_REFRESH_SECRET,
      { expiresIn: REFRESH_EXPIRES_IN }
    );

    return { accessToken, refreshToken };
  }

  async register(input: {
    name: string;
    email: string;
    password: string;
    preferredLocation?: string;
  }) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_EXISTS');
    }

    const rounds = env.NODE_ENV === 'production' ? 12 : 10;
    const passwordHash = await bcrypt.hash(input.password, rounds);
    const resolved = resolveLocationCoordinates(input.preferredLocation ?? 'Bengaluru');

    const user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: UserRole.USER,
        preference: {
          create: {
            preferredLocation: input.preferredLocation ?? 'Bengaluru',
            latitude: resolved?.latitude ?? 12.9716,
            longitude: resolved?.longitude ?? 77.5946,
            timezone: env.DEFAULT_TIMEZONE
          }
        }
      },
      include: { preference: true }
    });

    const { accessToken, refreshToken } = this.signTokens(user);
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS)
      }
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        preference: user.preference
      },
      accessToken,
      refreshToken
    };
  }

  async login(input: { email: string; password: string }) {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      include: { preference: true }
    });

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const { accessToken, refreshToken } = this.signTokens(user);
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS)
      }
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        preference: user.preference
      },
      accessToken,
      refreshToken
    };
  }

  async refresh(rawRefreshToken: string) {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token is required');
    }

    let decoded: RefreshTokenPayload;
    try {
      decoded = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    if (decoded.type !== 'refresh' || !decoded.sub) {
      throw new UnauthorizedError('Invalid refresh token payload');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { preference: true } } }
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedError('Refresh token has been revoked or expired');
    }

    // Rotate refresh token
    const { accessToken, refreshToken: nextRefreshToken } = this.signTokens(stored.user);
    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() }
      }),
      prisma.refreshToken.create({
        data: {
          userId: stored.user.id,
          tokenHash: hashToken(nextRefreshToken),
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS)
        }
      })
    ]);

    return {
      user: {
        id: stored.user.id,
        name: stored.user.name,
        email: stored.user.email,
        role: stored.user.role,
        preference: stored.user.preference
      },
      accessToken,
      refreshToken: nextRefreshToken
    };
  }

  async logout(rawRefreshToken?: string) {
    if (!rawRefreshToken) return;
    const tokenHash = hashToken(rawRefreshToken);
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() }
    });
  }

  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        preference: true
      }
    });
    if (!user) {
      throw new UnauthorizedError('User not found');
    }
    return user;
  }
}

export const authService = new AuthService();
