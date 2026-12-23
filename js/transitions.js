// Smooth cross-page transitions for PackLab
document.addEventListener('DOMContentLoaded', () => {
  // Fade in on load
  requestAnimationFrame(() => {
    document.body.classList.add('page-ready');
  });

  // Intercept internal HTML links for smooth fade-out
  document.querySelectorAll('a[href]').forEach(link => {
    const href = link.getAttribute('href');
    if (!href) return;
    if (
      href.startsWith('#') ||
      href.startsWith('http://') ||
      href.startsWith('https://') ||
      href.startsWith('mailto:') ||
      link.target === '_blank'
    ) {
      return;
    }

    link.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      document.body.classList.remove('page-ready');
      document.body.classList.add('page-leaving');
      setTimeout(() => {
        window.location.href = href;
      }, 240);
    });
  });
});

// Handle browser back/forward cache (bfcache)
window.addEventListener('pageshow', () => {
  document.body.classList.remove('page-leaving');
  document.body.classList.add('page-ready');
});
