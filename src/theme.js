function hexToRgba(hex, alpha) {
  const h = String(hex || '').replace('#', '')
  if (h.length !== 6) return `rgba(59,108,246,${alpha})`
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

export function isDarkMode(mode = 'auto') {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function applyTheme(settings = {}) {
  const html = document.documentElement
  const dark = isDarkMode(settings.theme || 'auto')
  html.classList.toggle('dark', dark)
  html.dataset.theme = settings.theme || 'auto'
  if (settings.accent) {
    html.style.setProperty('--primary', settings.accent)
    html.style.setProperty('--primary-soft', hexToRgba(settings.accent, dark ? 0.18 : 0.1))
    html.style.setProperty('--primary-line', hexToRgba(settings.accent, 0.35))
  }
  if (settings.title) document.title = settings.title
}
