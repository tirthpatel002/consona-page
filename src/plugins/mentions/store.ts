import type { MentionSuggestionItem } from './types'

export type MentionTrigger = '@' | '[['

export interface MentionMenuState {
  readonly open: boolean
  readonly trigger: MentionTrigger | null
  readonly items: readonly MentionSuggestionItem[]
  readonly activeIndex: number
  readonly anchor: DOMRect | null
}

const CLOSED: MentionMenuState = {
  open: false,
  trigger: null,
  items: [],
  activeIndex: 0,
  anchor: null,
}

/** External store bridging the `@` / `[[` suggestion plugins and the React menu overlay. */
export class MentionStore {
  private state: MentionMenuState = CLOSED
  private readonly listeners = new Set<() => void>()
  private choose: ((item: MentionSuggestionItem) => void) | null = null

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getState = (): MentionMenuState => this.state

  show(
    trigger: MentionTrigger,
    items: readonly MentionSuggestionItem[],
    anchor: DOMRect | null,
    choose: (item: MentionSuggestionItem) => void,
  ): void {
    this.choose = choose
    const activeIndex = Math.min(this.state.open ? this.state.activeIndex : 0, Math.max(items.length - 1, 0))
    this.set({ open: true, trigger, items, activeIndex, anchor })
  }

  close(): void {
    this.choose = null
    if (this.state.open) this.set(CLOSED)
  }

  setActive(index: number): void {
    if (this.state.open && index >= 0 && index < this.state.items.length) {
      this.set({ ...this.state, activeIndex: index })
    }
  }

  select(index = this.state.activeIndex): void {
    const item = this.state.items[index]
    if (item && this.choose) this.choose(item)
  }

  /** Returns true when the key was handled by the mention menu. */
  handleKey(event: Pick<KeyboardEvent, 'key'>): boolean {
    const { open, items, activeIndex } = this.state
    if (!open || items.length === 0) return false
    switch (event.key) {
      case 'ArrowDown':
        this.setActive((activeIndex + 1) % items.length)
        return true
      case 'ArrowUp':
        this.setActive((activeIndex - 1 + items.length) % items.length)
        return true
      case 'Enter':
      case 'Tab':
        this.select()
        return true
      case 'Escape':
        this.close()
        return true
      default:
        return false
    }
  }

  private set(next: MentionMenuState): void {
    this.state = next
    for (const listener of this.listeners) listener()
  }
}
