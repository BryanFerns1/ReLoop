import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import fs from 'fs';

function serveBackgroundFrames(): Plugin {
  const framesDir = path.resolve(__dirname, 'Background frames');
  const videoPath = path.resolve(__dirname, 'Background video.mp4');
  return {
    name: 'serve-background-frames',
    configureServer(server) {
      server.middlewares.use('/Background%20video.mp4', (_req, res, next) => {
        if (fs.existsSync(videoPath)) {
          const stat = fs.statSync(videoPath);
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Content-Length', stat.size);
          res.setHeader('Accept-Ranges', 'bytes');
          fs.createReadStream(videoPath).pipe(res);
          return;
        }
        next();
      });
      server.middlewares.use('/Background%20frames', (req, res, next) => {
        const fileName = (req.url || '/').replace(/^\/+/, '');
        const filePath = path.join(framesDir, fileName);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          res.setHeader('Content-Type', fileName.endsWith('.png') ? 'image/png' : 'image/jpeg');
          fs.createReadStream(filePath).pipe(res);
          return;
        }
        next();
      });
    },
    writeBundle() {
      const outDir = path.resolve(__dirname, 'dist', 'Background frames');
      if (fs.existsSync(framesDir)) {
        fs.mkdirSync(outDir, { recursive: true });
        for (const file of fs.readdirSync(framesDir)) {
          fs.copyFileSync(path.join(framesDir, file), path.join(outDir, file));
        }
      }
      if (fs.existsSync(videoPath)) {
        fs.copyFileSync(videoPath, path.resolve(__dirname, 'dist', 'Background video.mp4'));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serveBackgroundFrames()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    open: false,
  },
});
