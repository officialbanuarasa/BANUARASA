// ========================================================
// BANUARASA WEEKEND MARKET - LOCAL DEV & VERCEL-COMPATIBLE SERVER
// Mounts Shared Vercel Serverless Handlers + Vite Dev Middleware on Port 3000
// Zero Hardcoded Passwords / Zero In-Memory-Only Auth / Strict CORS & Cookies
// ========================================================

import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { applyStrictCors } from './server/lib/http';
import { dispatchApiRequest } from './server/routes/dispatcher';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  // Strict CORS (never wildcard '*' for credentialed origins)
  app.use((req: Request, res: Response, next) => {
    if (req.path.startsWith('/api/') || req.path === '/api') {
      const handled = applyStrictCors(req, res);
      if (handled) return;
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // --- UNIFIED API DISPATCHER (Identical to Vercel api/[...path].ts) ---
  app.all('/api/*', (req: Request, res: Response) => {
    dispatchApiRequest(req as any, res as any);
  });
  app.all('/api', (req: Request, res: Response) => {
    dispatchApiRequest(req as any, res as any);
  });

  // --- VITE MIDDLEWARE FOR DEV / STATIC FOR PROD ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[BANUARASA SERVER v3] Backend & Vite Dev Server aktif di http://0.0.0.0:${PORT}`);
  });
}

startServer();
