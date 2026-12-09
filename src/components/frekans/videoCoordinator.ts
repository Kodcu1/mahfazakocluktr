let activeVideoElement: HTMLVideoElement | null = null;

export function registerPlayingVideo(videoEl: HTMLVideoElement | null): void {
  if (!videoEl) return;
  if (activeVideoElement && activeVideoElement !== videoEl && !activeVideoElement.paused) {
    try {
      activeVideoElement.pause();
    } catch {
      // Ignore pause errors on unmounted elements
    }
  }
  activeVideoElement = videoEl;
}

export function releasePlayingVideo(videoEl: HTMLVideoElement | null): void {
  if (videoEl && activeVideoElement === videoEl) {
    activeVideoElement = null;
  }
}
