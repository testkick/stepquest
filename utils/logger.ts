/**
 * Production-Safe Logger
 *
 * Wraps all console methods in __DEV__ guards to ensure zero console output
 * in production builds. In development, logs are passed through normally.
 *
 * Usage:
 *   import { logger } from '@/utils/logger';
 *   logger.log('message');           // Only in __DEV__
 *   logger.warn('warning');          // Only in __DEV__
 *   logger.error('critical error');  // Always logged (production + dev)
 *   logger.info('info');             // Only in __DEV__
 */

/* eslint-disable no-console */

type LogLevel = 'log' | 'warn' | 'error' | 'info' | 'debug' | 'group' | 'groupEnd';

interface Logger {
  log: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
  debug: (...args: unknown[]) => void;
  group: (...args: unknown[]) => void;
  groupEnd: () => void;
}

/**
 * Create a dev-only log function
 * Returns a no-op in production builds
 */
const createDevLogger = (level: LogLevel): ((...args: unknown[]) => void) => {
  if (__DEV__) {
    return (...args: unknown[]) => {
      (console[level] as (...a: unknown[]) => void)(...args);
    };
  }
  return () => {};
};

/**
 * Production-safe logger instance
 *
 * - log, warn, info, debug, group, groupEnd: DEV only
 * - error: ALWAYS logged (critical issues need visibility in production)
 */
export const logger: Logger = {
  log: createDevLogger('log'),
  warn: createDevLogger('warn'),
  error: (...args: unknown[]) => {
    // Errors are ALWAYS logged, even in production
    console.error(...args);
  },
  info: createDevLogger('info'),
  debug: createDevLogger('debug'),
  group: createDevLogger('group'),
  groupEnd: __DEV__ ? () => console.groupEnd() : () => {},
};

/**
 * Suppress all console output (useful for tests)
 */
export const suppressLogs = (): (() => void) => {
  const originalConsole = {
    log: console.log,
    warn: console.warn,
    error: console.error,
    info: console.info,
    debug: console.debug,
  };

  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
  console.info = () => {};
  console.debug = () => {};

  return () => {
    console.log = originalConsole.log;
    console.warn = originalConsole.warn;
    console.error = originalConsole.error;
    console.info = originalConsole.info;
    console.debug = originalConsole.debug;
  };
};

export default logger;
