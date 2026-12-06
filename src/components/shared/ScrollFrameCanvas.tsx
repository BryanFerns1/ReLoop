import { useEffect, useRef } from 'react';

const FRAME_COUNT = 211;
const FRAME_DIR = 'Background frames';
const FRAME_PREFIX = 'frame_';
const FRAME_EXT = '.png';

function padFrame(num: number): string {
  return String(num).padStart(3, '0');
}

function frameUrl(index: number): string {
  return `/${FRAME_DIR}/${FRAME_PREFIX}${padFrame(index + 1)}${FRAME_EXT}`;
}

export function ScrollFrameCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', {
      alpha: false,
      desynchronized: true,
    });
    if (!ctx) return;

    const images: Array<HTMLImageElement | undefined> = new Array(FRAME_COUNT);
    let currentFrameFloat = 0;
    let targetFrame = 0;
    let lastDrawnIndex = -1;
    let rafId = 0;

    const drawFrame = (index: number) => {
      const clamped = Math.max(0, Math.min(FRAME_COUNT - 1, index));
      const img = images[clamped];
      if (!img || !img.complete || img.naturalWidth === 0) return;
      if (clamped === lastDrawnIndex) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;

      const scale = Math.max(vw / iw, vh / ih);
      const drawW = iw * scale;
      const drawH = ih * scale;
      const offsetX = (vw - drawW) * 0.5;
      const offsetY = (vh - drawH) * 0.5;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

      lastDrawnIndex = clamped;
    };

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const width = window.innerWidth;
      const height = window.innerHeight;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      lastDrawnIndex = -1;
      drawFrame(Math.round(currentFrameFloat));
    };

    const updateTargetFromScroll = () => {
      const track = document.getElementById('hero-story-track');
      const maxScroll = track
        ? Math.max(1, track.offsetHeight - window.innerHeight)
        : Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      targetFrame = progress * (FRAME_COUNT - 1);
    };

    const tick = () => {
      const diff = targetFrame - currentFrameFloat;
      if (Math.abs(diff) > 0.001) {
        currentFrameFloat += diff * 0.14;
      } else {
        currentFrameFloat = targetFrame;
      }

      drawFrame(Math.round(currentFrameFloat));
      rafId = requestAnimationFrame(tick);
    };

    const preloadFrames = () => {
      const firstImg = new Image();
      firstImg.decoding = 'async';
      firstImg.src = frameUrl(0);
      firstImg.onload = () => {
        drawFrame(0);
      };
      images[0] = firstImg;

      let nextToLoad = 1;
      const CONCURRENCY = 8;

      const loadNext = () => {
        if (nextToLoad >= FRAME_COUNT) return;
        const idx = nextToLoad++;
        const img = new Image();
        img.decoding = 'async';
        img.src = frameUrl(idx);
        img.onload = loadNext;
        img.onerror = loadNext;
        images[idx] = img;
      };

      for (let i = 0; i < CONCURRENCY; i++) {
        loadNext();
      }
    };

    window.addEventListener('scroll', updateTargetFromScroll, { passive: true });
    window.addEventListener('resize', resizeCanvas, { passive: true });

    resizeCanvas();
    preloadFrames();
    updateTargetFromScroll();
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', updateTargetFromScroll);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-0 h-screen w-screen overflow-hidden bg-[var(--background)] pointer-events-none" aria-hidden="true">
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        style={{
          willChange: 'transform',
          transform: 'translateZ(0)',
        }}
      />
    </div>
  );
}
