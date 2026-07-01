import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { authenticator } from 'otplib';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { UserRole, UserStatus } from '@prisma/client';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  // ── Register
  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: dto.email },
          { phone: dto.phone },
          { nationalId: dto.nationalId },
        ],
      },
    });

    if (existing) {
      throw new BadRequestException(
        'User with this email, phone, or national ID already exists',
      );
    }

    const passwordHash = await bcrypt.hash(
      dto.password,
      this.configService.get<number>('BCRYPT_ROUNDS', 12),
    );

    const user = await this.prisma.user.create({
      data: {
        nationalId: dto.nationalId,
        email: dto.email,
        phone: dto.phone,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        dateOfBirth: dto.dateOfBirth,
        gender: dto.gender,
        district: dto.district,
        role: dto.role ?? UserRole.GROUP_MEMBER,
      },
      select: this.safeUserSelect(),
    });

    await this.auditService.log({
      actorId: user.id,
      action: 'CREATE',
      entityType: 'User',
      entityId: user.id,
      newValues: { email: user.email, role: user.role },
    });

    this.eventEmitter.emit('user.registered', { user });

    return user;
  }

  // ── Validate User (for LocalStrategy)
  async validateUser(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) return null;

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) return null;

    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Your account has been suspended');
    }

    if (user.status === UserStatus.BLACKLISTED) {
      throw new ForbiddenException('Your account has been blacklisted');
    }

    return user;
  }

  // ── Login
  async login(user: any, ipAddress?: string, deviceId?: string) {
    if (user.twoFactorEnabled) {
      // Return partial token requiring 2FA
      const tempToken = this.jwtService.sign(
        { sub: user.id, twoFactorPending: true },
        { expiresIn: '5m' },
      );
      return { requiresTwoFactor: true, tempToken };
    }

    return this.generateTokenPair(user, ipAddress, deviceId);
  }

  // ── 2FA Verify
  async verifyTwoFactor(userId: string, otp: string, ipAddress?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.twoFactorSecret) {
      throw new BadRequestException('Two-factor authentication not set up');
    }

    const isValid = authenticator.verify({ token: otp, secret: user.twoFactorSecret });
    if (!isValid) {
      throw new UnauthorizedException('Invalid OTP code');
    }

    return this.generateTokenPair(user, ipAddress);
  }

  // ── Setup 2FA
  async setupTwoFactor(userId: string) {
    const secret = authenticator.generateSecret();
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    const otpAuthUrl = authenticator.keyuri(
      user.email,
      this.configService.get('APP_NAME'),
      secret,
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorSecret: secret },
    });

    return { secret, otpAuthUrl };
  }

  // ── Enable 2FA
  async enableTwoFactor(userId: string, otp: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const isValid = authenticator.verify({ token: otp, secret: user.twoFactorSecret });

    if (!isValid) throw new UnauthorizedException('Invalid OTP');

    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
    });

    return { message: 'Two-factor authentication enabled' };
  }

  // ── Refresh Tokens
  async refreshTokens(refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenRecord = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: true },
    });

    if (!tokenRecord || tokenRecord.isRevoked || tokenRecord.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token expired or revoked');
    }

    // Rotate: revoke old, issue new
    await this.prisma.refreshToken.update({
      where: { id: tokenRecord.id },
      data: { isRevoked: true },
    });

    return this.generateTokenPair(tokenRecord.user);
  }

  // ── Logout
  async logout(userId: string, refreshToken: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, token: refreshToken },
      data: { isRevoked: true },
    });

    await this.auditService.log({
      actorId: userId,
      action: 'LOGOUT',
      entityType: 'User',
      entityId: userId,
    });

    return { message: 'Logged out successfully' };
  }

  // ── Change Password
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);

    if (!isMatch) throw new BadRequestException('Current password is incorrect');

    const passwordHash = await bcrypt.hash(
      newPassword,
      this.configService.get<number>('BCRYPT_ROUNDS', 12),
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // Revoke all refresh tokens
    await this.prisma.refreshToken.updateMany({
      where: { userId },
      data: { isRevoked: true },
    });

    return { message: 'Password changed. Please login again.' };
  }

  // ── Forgot Password
  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return { message: 'If that email exists, a reset link was sent.' };

    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = await bcrypt.hash(resetToken, 10);

    // Store reset token (simplified — use separate table in production)
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        // In prod, store in a password_resets table with expiry
      } as any,
    });

    this.eventEmitter.emit('auth.password_reset_requested', {
      user,
      resetToken,
    });

    return { message: 'If that email exists, a reset link was sent.' };
  }

  // ── Internal: Generate Token Pair
  private async generateTokenPair(
    user: any,
    ipAddress?: string,
    deviceId?: string,
  ) {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = this.jwtService.sign(payload);
    const refreshTokenValue = crypto.randomBytes(40).toString('hex');
    const expiresIn = this.configService.get('JWT_REFRESH_EXPIRES_IN', '7d');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshTokenValue,
        expiresAt,
      },
    });

    // Update last login
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: ipAddress,
        lastLoginDevice: deviceId,
      },
    });

    await this.auditService.log({
      actorId: user.id,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      metadata: { ipAddress },
    });

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      expiresIn: 15 * 60,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
    };
  }

  private safeUserSelect() {
    return {
      id: true,
      email: true,
      phone: true,
      firstName: true,
      lastName: true,
      role: true,
      status: true,
      nationalId: true,
      district: true,
      createdAt: true,
    };
  }
}
