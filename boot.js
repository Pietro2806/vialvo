// If the app has not replaced the loading screen after 8 s, explain instead of staying blank.
setTimeout(function () {
  var el = document.querySelector('.boot-fail');
  if (el) el.hidden = false;
}, 8000);
// Apply the saved theme before the app loads, to avoid a flash of the other one. Light is the default.
// It must agree with src/app/theme.ts: this script can run after the app's own.
try {
  var theme = localStorage.getItem('psf.theme');
  if (theme === 'system') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
} catch (e) {
  document.documentElement.dataset.theme = 'light';
}
