import { loadConfig } from './config.js';
import { createOracleServer } from './server.js';

const config = loadConfig();

if (!config.hmacSecret || config.hmacSecret.length < 16) {
  console.error('[qalart-api] HMAC_SECRET must be set and at least 16 characters.');
  process.exit(1);
}

const instance = createOracleServer(config);

instance.server.listen(config.port, config.host, () => {
  console.log(
    `[qalart-api] listening on http://${config.host}:${config.port} (maxGuest=${config.sseMaxGuest}, maxOperator=${config.sseMaxOperator}, maxPerIp=${config.sseMaxPerIp}, heartbeatMs=${config.sseHeartbeatMs})`,
  );
});

const shutdown = (signal: string) => {
  console.log(`[qalart-api] received ${signal}, closing SSE streams...`);
  void instance.close().then(() => process.exit(0));
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
