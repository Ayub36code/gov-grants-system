import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import * as nodemailer from 'nodemailer';
import { NotificationChannel } from '@prisma/client';

interface SendNotificationDto {
  userId: string;
  title: string;
  body: string;
  channel: NotificationChannel;
  metadata?: any;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private emailTransporter: nodemailer.Transporter;

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
  ) {
    this.emailTransporter = nodemailer.createTransport({
      host: this.configService.get('SMTP_HOST'),
      port: this.configService.get<number>('SMTP_PORT', 587),
      secure: this.configService.get('SMTP_SECURE') === 'true',
      auth: {
        user: this.configService.get('SMTP_USER'),
        pass: this.configService.get('SMTP_PASS'),
      },
    });
  }

  async send(dto: SendNotificationDto) {
    const notification = await this.prisma.notification.create({
      data: {
        userId: dto.userId,
        title: dto.title,
        body: dto.body,
        channel: dto.channel,
        metadata: dto.metadata,
      },
    });

    try {
      if (dto.channel === NotificationChannel.EMAIL) {
        await this.sendEmail(dto.userId, dto.title, dto.body);
      } else if (dto.channel === NotificationChannel.SMS) {
        await this.sendSms(dto.userId, dto.body);
      }

      await this.prisma.notification.update({
        where: { id: notification.id },
        data: { status: 'SENT', sentAt: new Date() },
      });
    } catch (error) {
      this.logger.error(`Failed to send ${dto.channel} notification`, error);
      await this.prisma.notification.update({
        where: { id: notification.id },
        data: { status: 'FAILED', failReason: error.message },
      });
    }

    return notification;
  }

  async sendBulk(userIds: string[], dto: Omit<SendNotificationDto, 'userId'>) {
    return Promise.all(userIds.map((userId) => this.send({ ...dto, userId })));
  }

  private async sendEmail(userId: string, subject: string, body: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true },
    });

    if (!user?.email) return;

    await this.emailTransporter.sendMail({
      from: this.configService.get('EMAIL_FROM'),
      to: user.email,
      subject,
      html: this.buildEmailHtml(user.firstName, subject, body),
    });
  }

  private async sendSms(userId: string, message: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });

    if (!user?.phone) return;

    // Twilio integration
    const accountSid = this.configService.get('TWILIO_ACCOUNT_SID');
    const authToken = this.configService.get('TWILIO_AUTH_TOKEN');
    if (!accountSid || !authToken) return;

    const client = require('twilio')(accountSid, authToken);
    await client.messages.create({
      body: message,
      from: this.configService.get('TWILIO_PHONE_NUMBER'),
      to: user.phone,
    });
  }

  private buildEmailHtml(name: string, title: string, body: string) {
    return `
      <!DOCTYPE html>
      <html>
      <head><style>
        body { font-family: Arial, sans-serif; background: #f4f4f4; }
        .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 8px; padding: 30px; }
        .header { background: #1a3c6e; color: white; padding: 20px; border-radius: 8px 8px 0 0; text-align: center; }
        .content { padding: 20px; color: #333; }
        .footer { text-align: center; font-size: 12px; color: #888; padding: 20px; }
      </style></head>
      <body>
        <div class="container">
          <div class="header"><h2>Government Grants System</h2></div>
          <div class="content">
            <h3>Dear ${name},</h3>
            <h4>${title}</h4>
            <p>${body}</p>
          </div>
          <div class="footer">This is an automated message from the Government Grants Monitoring System.<br/>Do not reply to this email.</div>
        </div>
      </body>
      </html>
    `;
  }

  async getUserNotifications(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [data, total, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, readAt: null, status: 'SENT' } }),
    ]);

    return { data, meta: { total, page, limit, unread } };
  }

  async markAsRead(notificationId: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
