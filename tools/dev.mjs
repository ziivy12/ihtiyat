// تجربة محلية كاملة ببيانات وهمية: npm run dev
import { build } from '../build.mjs';
import { ANON, startServer } from './local/server.mjs';
import { PASS } from './local/db.mjs';
const port = +(process.env.PORT || 4720);
await build({ out: '.dev', api: 'http://localhost:' + port, key: ANON, quiet: true });
await startServer({ port, dir: '.dev' });
console.log(`http://localhost:${port}\nمسؤول: 900100 · معلم: 910001 · الرمز: ${PASS}`);
