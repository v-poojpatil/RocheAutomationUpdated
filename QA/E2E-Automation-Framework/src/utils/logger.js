import pino from 'pino';
import { getConfig } from '../../config/config.js';

let _logger = null;

export function getLogger(name) {
  if (!_logger) {
    const config = getConfig();
    _logger = pino({
      level: config.logLevel,
      transport: {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard' },
      },
    });
  }
  return name ? _logger.child({ module: name }) : _logger;
}
