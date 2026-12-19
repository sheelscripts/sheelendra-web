// Runs in <head> before first paint so a saved light theme never flashes dark.
try {
  if (localStorage.getItem('sheelendra-theme') === 'light') {
    document.documentElement.classList.remove('dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#F8F6F1');
  }
} catch {
  // Storage blocked: keep the default dark theme.
}

// Marks how the page was reached, for the entrance rules in style.css:
// data-arrived after a page transition, data-from-detail when coming back
// from a project or experience page (its image morphs into a list row).
// pagereveal must be registered before first render.
addEventListener('pagereveal', (event) => {
  const root = document.documentElement;
  const from = event.viewTransition && navigation.activation?.from?.url;
  const fromDetail = Boolean(from) && /^\/(projects|experience)\/[^/]+\/$/.test(new URL(from).pathname);

  root.toggleAttribute('data-arrived', Boolean(event.viewTransition));
  root.toggleAttribute('data-from-detail', fromDetail);
});
