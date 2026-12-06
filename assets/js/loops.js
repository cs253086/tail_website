// Plays a robot's loop while its card is mostly in view, and pauses it when it
// scrolls away. Nothing is downloaded until then (preload="none"), and readers
// who ask for reduced motion keep the still picture.

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const videos = document.querySelectorAll('video[data-loop]');

if (!reduced && videos.length && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) entry.target.play().catch(() => {});
      else entry.target.pause();
    }
  }, { threshold: 0.5 });
  videos.forEach((video) => observer.observe(video));
}
