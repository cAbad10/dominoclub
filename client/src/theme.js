// The look of the whole app. Colours live in styles.css under [data-theme].
const KEY = 'domino-theme'

export const THEMES = [
  { id: 'classic', label: 'Classic' },
  { id: 'tropical', label: 'Tropical' },
]

export function readTheme() {
  try {
    const saved = window.localStorage.getItem(KEY)
    if (THEMES.some(t => t.id === saved)) return saved
  } catch (_) {}
  return 'classic'
}

export function applyTheme(id) {
  document.documentElement.dataset.theme = id
  try { window.localStorage.setItem(KEY, id) } catch (_) {}
}
