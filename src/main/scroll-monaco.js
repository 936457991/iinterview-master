// Executed in the editor frame. CoderPad also uses .monaco-editor for a
// wrapper and for tiny measurement widgets, so start from the code viewport.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Electron evaluates this file as a function expression via ?raw.
async function scrollMonaco(action) {
  const candidates = Array.from(document.querySelectorAll('.editor-scrollable')).filter((view) => {
    const root = view.closest('.monaco-editor')
    if (
      !root ||
      root.closest('.original-in-monaco-diff-editor') ||
      !view.querySelector('.view-lines .view-line') ||
      !view.checkVisibility({ opacityProperty: true })
    )
      return false
    const rect = view.getBoundingClientRect()
    return (
      Math.min(innerWidth, rect.right) - Math.max(0, rect.left) >= 60 &&
      Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top) >= 32
    )
  })
  const viewport =
    candidates.find((view) => view.closest('.monaco-editor').contains(document.activeElement)) ??
    candidates.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]
  if (!viewport) return false

  const root = viewport.closest('.monaco-editor')
  const step = Math.round(viewport.clientHeight * 0.8) * (action === 'up' ? -1 : 1)
  const editor = window.monaco?.editor
    ?.getEditors?.()
    .find((instance) => instance.getDomNode() === root)
  if (editor) {
    editor.setScrollTop(action === 'top' ? 0 : editor.getScrollTop() + step)
    return true
  }

  // Bundled Monaco renders virtual lines. Its scrollTop can stay zero even
  // when the first visible line changes. Track the gutter and thumb instead.
  const position = () => {
    const line = root.querySelector('.line-numbers')
    const thumb = viewport.querySelector('.scrollbar.vertical .slider')
    return [
      line?.textContent,
      line?.getBoundingClientRect().top,
      thumb?.style.top,
      viewport.querySelector('.view-lines')?.getBoundingClientRect().top
    ].join('/')
  }
  const before = position()
  const deltaY = action === 'top' ? -100000000 : step
  const wheel = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
  // Monaco maps each legacy 120-unit wheel tick to 50 CSS pixels.
  Object.defineProperty(wheel, 'wheelDeltaY', { value: (-deltaY * 120) / 50 })
  viewport.dispatchEvent(wheel)
  await new Promise((resolve) => setTimeout(resolve, 200))
  if (!viewport.isConnected || position() !== before) return true

  // If synthetic input was ignored, only target an unobstructed code pane.
  // A child frame's coordinates are not relative to the WebContentsView.
  if (window !== window.top) return true
  const rect = viewport.getBoundingClientRect()
  const x = Math.floor((Math.max(0, rect.left) + Math.min(innerWidth, rect.right)) / 2)
  const y = Math.floor((Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2)
  return viewport.contains(document.elementFromPoint(x, y))
    ? { x, y, height: viewport.clientHeight }
    : true
}
