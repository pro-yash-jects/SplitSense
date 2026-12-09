import { spawn } from 'node:child_process';

const children = [
  spawn('npm', ['--prefix', 'backend', 'run', 'dev'], { stdio: 'inherit' }),
  spawn('npm', ['--prefix', 'frontend', 'run', 'dev'], { stdio: 'inherit' }),
];

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

for (const child of children) {
  child.on('exit', (code) => {
    if (code && code !== 0) {
      shutdown();
    }
  });
}
