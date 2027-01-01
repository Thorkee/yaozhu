import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 4780);
const host = process.env.HOST ?? (process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1');
const dataFile = process.env.DATA_FILE ?? fileURLToPath(new URL('../data/yaozhu.json', import.meta.url));

// Where phones on the same network find this computer, if it listens to them at all
const nearby = 'PHONES_URL' in process.env ? [process.env.PHONES_URL].filter(Boolean) : host !== '0.0.0.0' ? [] : Object.values(networkInterfaces()).flat()
  .filter(({ family, internal }) => family === 'IPv4' && !internal).map(({ address }) => `http://${address}:${port}`);

const { server, store, endStreams } = createApp({
  dataFile, setupCode: process.env.SETUP_CODE, presetsAllowed: process.env.PRESETS !== 'off', nearby: nearby[0],
});

if (process.argv.includes('--forget-password')) {
  store.update({ admin: null, sessions: {} });
  console.log('The password is gone. Start the app and open /admin to choose a new one.');
  process.exit();
}

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is taken. Try another one: PORT=${port + 1} npm start` : error);
  process.exit(1);
});
server.listen(port, host, () => {
  console.log(`Raffle    http://localhost:${port}/`);
  console.log(`Settings  http://localhost:${port}/admin`);
  for (const origin of nearby) console.log(`Phones    ${origin}/watch  (on the same network)`);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { endStreams(); server.close(() => process.exit()); });
}
