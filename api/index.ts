// Vercel entry point: the same Hono API as src/server/main.ts, without the Node listener or static
// files (Vercel serves dist/ itself). vercel.json rewrites every /api/* request here, and the
// original path is kept, so the app's /api/... routes match unchanged. Runs on the Node.js runtime.
import { handle } from 'hono/vercel';
import { createApp } from '../src/server/app';
import { readConfig } from '../src/server/config';

const handler = handle(createApp({ config: readConfig() }));

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export const HEAD = handler;
