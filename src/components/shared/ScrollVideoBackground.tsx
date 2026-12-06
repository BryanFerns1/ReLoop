import { useEffect, useRef } from 'react';

export function ScrollVideoBackground() {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let targetTime = 0;
    let currentTime = 0;
    let rafId = 0;

    const updateTargetFromScroll = () => {
      const duration = video.duration;
      if (!duration || Number.isNaN(duration)) return;

      const track = document.getElementById('hero-story-track');
      const maxTrackScroll = track
        ? Math.max(1, track.offsetHeight - window.innerHeight)
        : Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

      const progress = Math.max(0, Math.min(1, window.scrollY / maxTrackScroll));
      targetTime = progress * duration;
    };

    const tick = () => {
      const diff = targetTime - currentTime;
      if (Math.abs(diff) > 0.005) {
        currentTime += diff * 0.12;
      } else {
        currentTime = targetTime;
      }

      // Never queue a new seek while the decoder is already seeking
      if (
        video.readyState >= 2 &&
        !video.seeking &&
        Math.abs(video.currentTime - currentTime) > 0.035
      ) {
        video.currentTime = currentTime;
      }

      rafId = requestAnimationFrame(tick);
    };

    const onLoadedMetadata = () => {
      video.pause();
      updateTargetFromScroll();
      currentTime = targetTime;
      video.currentTime = currentTime;
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    window.addEventListener('scroll', updateTargetFromScroll, { passive: true });
    window.addEventListener('resize', updateTargetFromScroll, { passive: true });

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      window.removeEventListener('scroll', updateTargetFromScroll);
      window.removeEventListener('resize', updateTargetFromScroll);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-0 h-screen w-screen overflow-hidden bg-[var(--background)] pointer-events-none"
      aria-hidden="true"
    >
      <video
        ref={videoRef}
        src="/Background%20video.mp4"
        muted
        playsInline
        preload="auto"
        className="h-full w-full object-cover"
        style={{ willChange: 'transform', transform: 'translateZ(0)' }}
      />
    </div>
  );
}
