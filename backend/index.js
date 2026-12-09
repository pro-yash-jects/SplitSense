import { createApp } from './src/app.js';

const { app, db, config } = createApp();

const server = app.listen(config.port, () => {
  console.log(`SplitSense API v2.0.0 listening on http://localhost:${config.port}`);
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down gracefully...`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
