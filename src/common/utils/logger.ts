import { createLogger, format, transports, Logger } from 'winston';
import { LoggerService } from '@nestjs/common';

export class WinstonLogger implements LoggerService {
  private static instance: WinstonLogger;
  private logger: Logger;

  private constructor() {
    this.logger = createLogger({
      level: process.env.LOG_LEVEL || 'info',
      format: format.combine(
        format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        format.errors({ stack: true }),
        format.json(),
      ),
      transports: [
        new transports.Console({
          format: format.combine(
            format.colorize(),
            format.printf(({ timestamp, level, message, context, ...meta }) =>
              `[${timestamp}] [${context ?? 'App'}] ${level}: ${message}${
                Object.keys(meta).length ? ' ' + JSON.stringify(meta) : ''
              }`,
            ),
          ),
        }),
        new transports.File({ filename: process.env.LOG_FILE || 'logs/app.log', maxsize: 10 * 1024 * 1024, maxFiles: 5 }),
        new transports.File({ filename: 'logs/error.log', level: 'error', maxsize: 10 * 1024 * 1024, maxFiles: 3 }),
      ],
    });
  }

  static getInstance(): WinstonLogger {
    if (!WinstonLogger.instance) WinstonLogger.instance = new WinstonLogger();
    return WinstonLogger.instance;
  }

  log(message: string, context?: string) { this.logger.info(message, { context }); }
  error(message: string, trace?: string, context?: string) { this.logger.error(message, { trace, context }); }
  warn(message: string, context?: string) { this.logger.warn(message, { context }); }
  debug(message: string, context?: string) { this.logger.debug(message, { context }); }
  verbose(message: string, context?: string) { this.logger.verbose(message, { context }); }
}
