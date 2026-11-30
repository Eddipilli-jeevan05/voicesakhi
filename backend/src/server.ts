import { createApp } from './app';
import { env } from './config/env';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`VoiceSakhi backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  console.log(`Allowed CORS origin: ${env.CORS_ORIGIN}`);
});

export default server;
