import { useEffect } from 'react'
import { useNavigate } from 'react-router'

import { useTaskUI } from './useTaskUI'

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

/** Desktop shortcuts: N = new task, / = search all tasks. */
export function useKeyboardShortcuts() {
  const { openCreate } = useTaskUI()
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      // Don't fire while a dialog or menu is open.
      if (document.querySelector('[role="dialog"], [role="menu"]')) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        openCreate()
      } else if (e.key === '/') {
        e.preventDefault()
        navigate('/tasks?focus=search')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openCreate, navigate])
}
