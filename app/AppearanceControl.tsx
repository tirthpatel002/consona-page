import { useState } from 'react'
import type { AppearanceSetting } from '../src/editor/core'
import { chooseAppearance, currentAppearance } from './appearance'

const OPTIONS: readonly { readonly value: AppearanceSetting; readonly label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

/** Three-way appearance switch. The choice is a workspace preference and survives a reload. */
export function AppearanceControl() {
  const [setting, setSetting] = useState<AppearanceSetting>(() => currentAppearance())
  return (
    <details className="storage-tools appearance-control">
      <summary>Appearance</summary>
      <p className="storage-tools__hint">System follows the operating system and changes with it.</p>
      <div className="appearance-control__row" role="group" aria-label="Appearance">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`appearance-control__btn${setting === option.value ? ' is-active' : ''}`}
            aria-pressed={setting === option.value}
            onClick={() => {
              chooseAppearance(option.value)
              setSetting(option.value)
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
    </details>
  )
}
