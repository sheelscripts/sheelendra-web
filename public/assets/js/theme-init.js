// Runs in <head> before first paint so a saved light theme never flashes dark.
try {
  if (localStorage.getItem('sheelendra-theme') === 'light') {
    document.documentElement.classList.remove('dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#F8F6F1');
  }
} catch {
  // Storage blocked: keep the default dark theme.
}
