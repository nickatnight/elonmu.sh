import type { Clock, Logger } from './ports';

export const systemClock: Clock = { now: () => new Date() };

export const consoleLogger: Logger = {
  warn: (msg, meta) => console.warn(`⚠️ ${msg}`, meta ?? '')
};
