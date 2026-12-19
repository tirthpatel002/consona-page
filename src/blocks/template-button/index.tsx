import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useDatabaseHost, type DatabaseHost } from '../../database/ui/host'
import { blockPlugin, defineBlock, Popover, type JsonObject } from '../../editor/core'
import { ButtonBuilder } from './ButtonBuilder'
import {
  setTemplateButtonPageHost,
  TemplateButtonPageHostProvider,
  useTemplateButtonPageHost,
  type TemplateButtonPageHost,
  type TemplateButtonPageSummary,
} from './host'
import {
  BLOCK_TEMPLATE_KINDS,
  BUTTON_ICONS,
  compileBlockTemplateItem,
  compileInsertBlocksStep,
  createDefaultStep,
  hasExecutableActions,
  isSafeButtonHttpUrl,
  reorderSteps,
  templateButtonSchema,
  templateButtonTemplate,
  type BlockTemplateItem,
  type BlockTemplateKind,
  type ButtonStep,
  type ButtonStepType,
  type TemplateButtonProps,
} from './model'
import './template-button.css'

async function runAddDatabaseRow(host: DatabaseHost, databaseId: string, title?: string): Promise<boolean> {
  const id = databaseId.trim()
  if (!id) return false
  const db = await host.store.getDatabase(id)
  if (!db) return false
  const titleProp = db.schema.properties.find((prop) => prop.type === 'title')
  const values: Record<string, unknown> = {}
  if (titleProp && title && title.trim().length > 0) {
    values[titleProp.id] = title.trim()
  }
  const result = await host.engine.edit(id, {
    steps: [{ op: 'addRow', values }],
    ...(host.currentActor ? { actor: host.currentActor } : {}),
  })
  return result.ok
}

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
  const [builderOpen, setBuilderOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const pageHost = useTemplateButtonPageHost()
  const databaseHost = useDatabaseHost()

  // The button's job is to run authoring/workspace actions: draw nothing in the read view.
  if (!editable) return null

  const executable = hasExecutableActions(props)

  const commitLabel = (raw: string) => {
    const label = raw.trim()
    setDraft(null)
    if (label && label !== props.label) update({ ...props, label })
  }

  const executeActions = async () => {
    setStatusMessage(null)
    const steps = props.steps
    if (steps && steps.length > 0) {
      for (const step of steps) {
        if (step.type === 'insertBlocks') {
          const nodes = compileInsertBlocksStep(step)
          if (nodes.length > 0) insertAfter?.(nodes)
        } else if (step.type === 'openUrl') {
          if (isSafeButtonHttpUrl(step.url)) {
            window.open(step.url.trim(), '_blank', 'noopener,noreferrer')
          } else {
            setStatusMessage('Blocked unsafe URL.')
          }
        } else if (step.type === 'openPage') {
          const pageId = step.pageId.trim()
          if (pageId && pageHost) pageHost.openPage(pageId)
        } else if (step.type === 'addDatabaseRow') {
          if (databaseHost && step.databaseId.trim()) {
            await runAddDatabaseRow(databaseHost, step.databaseId, step.title)
          }
        }
      }
      return
    }
    if (props.content.length > 0) {
      insertAfter?.(props.content)
    }
  }

  const handleClick = () => {
    if (!executable) return
    if (props.confirmMessage && props.confirmMessage.trim().length > 0) {
      setConfirmOpen(true)
      return
    }
    void executeActions()
  }

  if (draft !== null) {
    return (
      <div className="page-tplbtn">
        <input
          className="page-tplbtn__label"
          aria-label="Button label"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onBlur={(e) => commitLabel(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitLabel(e.currentTarget.value)
            if (e.key === 'Escape') setDraft(null)
          }}
        />
      </div>
    )
  }

  const confirmDialog =
    confirmOpen && typeof document !== 'undefined'
      ? createPortal(
          <div className="page-tplbtn__dialog-backdrop" role="presentation" onClick={() => setConfirmOpen(false)}>
            <div
              className="page-tplbtn__dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Confirm action"
              onClick={(event) => event.stopPropagation()}
            >
              <p className="page-tplbtn__dialog-message">{props.confirmMessage}</p>
              <div className="page-tplbtn__dialog-actions">
                <button type="button" className="page-tplbtn__dialog-cancel" onClick={() => setConfirmOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="page-tplbtn__dialog-confirm"
                  onClick={() => {
                    setConfirmOpen(false)
                    void executeActions()
                  }}
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null

  return (
    <div className="page-tplbtn">
      <button
        type="button"
        className="page-tplbtn__button"
        disabled={!executable}
        title="Click to run, double-click to rename"
        onClick={handleClick}
        onDoubleClick={() => setDraft(props.label)}
        onKeyDown={(e) => {
          if (e.key === 'F2' || (e.key === 'Enter' && e.shiftKey)) {
            e.preventDefault()
            setDraft(props.label)
          }
        }}
      >
        <span className="page-tplbtn__prefix" aria-hidden="true">
          {props.icon ? props.icon : '+'}
        </span>{' '}
        {props.label}
      </button>

      <Popover
        label="Button builder"
        open={builderOpen}
        onOpenChange={setBuilderOpen}
        className="page-tplbtn__builder-popover"
        trigger={({ open, toggle }) => (
          <button
            type="button"
            className={`page-tplbtn__config-btn${open ? ' is-open' : ''}`}
            aria-label="Configure button"
            aria-expanded={open}
            aria-haspopup="dialog"
            title="Configure button steps"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              toggle(event)
            }}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
          </button>
        )}
      >
        <ButtonBuilder
          props={props}
          hasPageHost={pageHost !== null}
          hasDatabaseHost={databaseHost !== null}
          onUpdate={update}
          onClose={() => setBuilderOpen(false)}
        />
      </Popover>

      {statusMessage ? (
        <span className="page-tplbtn__status" role="status">
          {statusMessage}
        </span>
      ) : null}

      {confirmDialog}
    </div>
  )
}

/** A visual multi-step action/template button block (insert blocks, open URL/page, add database row). */
export const templateButtonBlock = defineBlock<TemplateButtonProps>({
  type: 'templateButton',
  title: 'Template button',
  description: 'Runs visual button steps or inserts saved blocks on click',
  keywords: ['template', 'button', 'action', 'automation', 'preset', 'snippet'],
  schema: templateButtonSchema,
  template: templateButtonTemplate,
  ops: {
    write: true,
    hint: 'label: button text; optional icon, confirmMessage; steps (insertBlocks|openUrl|openPage|addDatabaseRow) or legacy content nodes',
  },
  render: (props, { editable, update, insertAfter }) => (
    <TemplateButton props={props} editable={editable} update={update} insertAfter={insertAfter} />
  ),
})

export const templateButtonPlugin = blockPlugin(templateButtonBlock)

export {
  BLOCK_TEMPLATE_KINDS,
  BUTTON_ICONS,
  compileBlockTemplateItem,
  compileInsertBlocksStep,
  createDefaultStep,
  hasExecutableActions,
  isSafeButtonHttpUrl,
  reorderSteps,
  setTemplateButtonPageHost,
  TemplateButtonPageHostProvider,
  templateButtonSchema,
  templateButtonTemplate,
  useTemplateButtonPageHost,
  type BlockTemplateItem,
  type BlockTemplateKind,
  type ButtonStep,
  type ButtonStepType,
  type TemplateButtonPageHost,
  type TemplateButtonPageSummary,
  type TemplateButtonProps,
}
