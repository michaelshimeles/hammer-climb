import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 4310);
createServer((_, res) => res.end('placeholder')).listen(port, () => console.log(`listening on ${port}`));
