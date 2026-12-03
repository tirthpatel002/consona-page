import { useState } from 'react'
import * as z from 'zod/mini'
import { blockPlugin, defineBlock, isJsonObject, type JsonObject } from '../../editor/core'
import './template-button.css'

const templateButtonSchema = z.object({
  label: z.string().check(z.minLength(1, 'The button needs a label')),
  /** Top-level nodes inserted after this block on click. Edit them with the page's block props editor. */
  content: z.array(z.custom<JsonObject>((v) => isJsonObject(v))),
})

type TemplateButtonProps = z.infer<typeof templateButtonSchema>

const templateButtonTemplate = (): TemplateButtonProps => ({
  label: 'Add a section',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'New section' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Write here…' }] },
  ],
})

function TemplateButton({
  props,
  editable,
  update,
  insertAfter,
}: {
  readonly props: TemplateButtonProps
  readonly editable: boolean
  readonly update: (next: TemplateButtonProps) => boolean
  readonly insertAfter?: (nodes: readonly JsonObject[]) => boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <div className="page-tplbtn">
      <button
        type="button"
        className="page-tplbtn__button"
        disabled={props.content.length === 0}
        onClick={() => {
          insertAfter?.(props.content)
        }}
      >
        + {draft ?? props.label}
      </button>
      {editable ? (
        <input
          className="page-tplbtn__label"
          aria-label="Button label"
          value={draft ?? props.label}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onBlur={(e) => {
            const label = e.currentTarget.value.trim()
            setDraft(null)
            if (label && label !== props.label) update({ ...props, label })
          }}
        />
      ) : null}
    </div>
  )
}

/** A button that drops a fixed set of blocks into the page. Configure the blocks in the props editor. */
export const templateButtonBlock = defineBlock<TemplateButtonProps>({
  type: 'templateButton',
  title: 'Template button',
  description: 'Inserts a saved set of blocks on click',
  keywords: ['template', 'button', 'preset', 'snippet'],
  schema: templateButtonSchema,
  template: templateButtonTemplate,
  ops: { write: true, hint: 'label: button text; content: top-level nodes to insert on click' },
  render: (props, { editable, update, insertAfter }) => (
    <TemplateButton props={props} editable={editable} update={update} insertAfter={insertAfter} />
  ),
})

export const templateButtonPlugin = blockPlugin(templateButtonBlock)
