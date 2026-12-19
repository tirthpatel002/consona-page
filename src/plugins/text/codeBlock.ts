import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { common, createLowlight } from 'lowlight'
import './codeBlock.css'

import { defineOperation } from '../../editor/core'
import { CodeBlockView } from './CodeBlockView'
export { CODE_LANGUAGES, filterCodeLanguages, findCodeLanguage, type CodeLanguageOption } from './codeLanguages'

/** Tab inside a code block: two spaces, one undo step. */
export const indentCode = defineOperation('indentCode', (chain) => chain.insertContent('  '))

const lowlight = createLowlight(common)

/** Fenced code block with syntax highlighting, searchable language dropdown, wrap, line numbers, and caption. */
export const codeBlockExtension = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      wrap: {
        default: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-wrap') === 'true',
        renderHTML: (attrs: Record<string, unknown>) => (attrs.wrap ? { 'data-wrap': 'true' } : {}),
      },
      lineNumbers: {
        default: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-line-numbers') === 'true',
        renderHTML: (attrs: Record<string, unknown>) => (attrs.lineNumbers ? { 'data-line-numbers': 'true' } : {}),
      },
      caption: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-caption') ?? '',
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs.caption === 'string' && attrs.caption.length > 0 ? { 'data-caption': attrs.caption } : {},
      },
    }
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: ({ editor }) => {
        if (!editor.isActive('codeBlock')) return false
        return indentCode.run(editor)
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView, {
      className: 'page-code-block',
      stopEvent: ({ event }) => {
        const target = event.target
        return target instanceof Element && target.closest('[data-block-ui]') !== null
      },
    })
  },
}).configure({ lowlight, defaultLanguage: null })
