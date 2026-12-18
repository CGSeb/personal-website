import { createSignupServer } from './server.ts';

const port = Number(process.env.PORT ?? 3000);
const apiKey = process.env.LUMAIL_API_KEY;
const server = createSignupServer({
  apiKey,
  allowedOrigin: process.env.ALLOWED_ORIGIN ?? 'https://sebastienmichon.fr',
});

if (!apiKey) console.error('LUMAIL_API_KEY is missing: every sign-up will be refused');
server.listen(port, () => console.log(`Sign-up service listening on :${port}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => server.close(() => process.exit(0)));
