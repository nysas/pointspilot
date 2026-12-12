// Vercel entry point: the same Hono API as src/server/main.ts, without the Node listener or static
// files (Vercel serves dist/ itself). vercel.json rewrites every /api/* request here, and the
// original path is kept, so the app's /api/... routes match unchanged. Runs on the Node.js runtime.
//
// The server source uses extensionless imports, which plain Node ESM cannot resolve. Like
// `npm start`, it is loaded through tsx; vercel.json ships src/ with the function (includeFiles).
import { register } from 'tsx/esm/api';
import { handle } from 'hono/vercel';

register();
const { createApp } = await import('../src/server/app');
const { readConfig } = await import('../src/server/config');

const handler = handle(createApp({ config: readConfig() }));

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export const HEAD = handler;
