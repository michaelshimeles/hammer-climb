/** Runs the room server with reload on 4310 and Vite on 4311. */
import { spawn } from 'node:child_process';

const kids = [
  spawn(process.execPath, ['--watch', 'server/index.ts'], { stdio: 'inherit', env: { ...process.env, PORT: '4310' } }),
  spawn('npx', ['vite'], { stdio: 'inherit' }),
];
const stop = () => { for (const k of kids) k.kill(); process.exit(); };
for (const k of kids) k.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
