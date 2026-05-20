import { buildServer } from './server.js';
import { config } from './config.js';

async function main() {
  const server = await buildServer();

  try {
    await server.listen({ port: config.port, host: '0.0.0.0' });
    server.log.info(`Notification service running on port ${config.port}`);
    server.log.info(`DRY_RUN: ${config.dryRun}`);
    server.log.info(`Preference check: ${config.enablePreferenceCheck}`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
}

main();
