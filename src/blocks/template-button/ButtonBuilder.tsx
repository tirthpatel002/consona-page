import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  BLOCK_TEMPLATE_KINDS,
  BLOCK_TEMPLATE_LABELS,
  BUTTON_ICONS,
  createDefaultStep,
  isSafeButtonHttpUrl,
  newStepId,
  reorderSteps,
  type BlockTemplateItem,
  type BlockTemplateKind,
  type ButtonStep,
  type ButtonStepType,
  type TemplateButtonProps,
} from './model'

const STEP_LABELS: Record<ButtonStepType, string> = {
  insertBlocks: 'Insert blocks',
  openUrl: 'Open URL',
  openPage: 'Open page',
  addDatabaseRow: 'Add database row',
}

export interface ButtonBuilderProps {
  readonly props: TemplateButtonProps
  readonly hasPageHost: boolean
  readonly hasDatabaseHost: boolean
  readonly onUpdate: (next: TemplateButtonProps) => boolean
  readonly onClose: () => void
}

export function ButtonBuilder({ props, hasPageHost, hasDatabaseHost, onUpdate, onClose }: ButtonBuilderProps) {
  const [label, setLabel] = useState(props.label)
  const [confirmEnabled, setConfirmEnabled] = useState(Boolean(props.confirmMessage?.trim()))
  const [confirmText, setConfirmText] = useState(props.confirmMessage ?? 'Run this button action?')
  const steps: readonly ButtonStep[] = props.steps ?? []

  const commitProps = (patch: Partial<TemplateButtonProps>) => {
    const next: TemplateButtonProps = {
      ...props,
      ...patch,
    }
    onUpdate(next)
  }

  const updateSteps = (nextSteps: ButtonStep[]) => {
    commitProps({ steps: nextSteps })
  }

  const updateStepAt = (index: number, nextStep: ButtonStep) => {
    updateSteps(steps.map((s, i) => (i === index ? nextStep : s)))
  }

  const addStep = (type: ButtonStepType) => {
    updateSteps([...steps, createDefaultStep(type)])
  }

  const removeStep = (index: number) => {
    updateSteps(steps.filter((_, i) => i !== index))
  }

  const moveStep = (from: number, to: number) => {
    updateSteps(reorderSteps(steps, from, to))
  }

  return (
    <div className="page-tplbtn__builder" data-block-ui="">
      <div className="page-tplbtn__builder-header">
        <span className="page-tplbtn__builder-title">Configure button</span>
        <button type="button" className="page-tplbtn__builder-close" onClick={onClose}>
          Done
        </button>
      </div>

      <div className="page-tplbtn__section">
        <label className="page-tplbtn__field-label" htmlFor="tplbtn-label-input">
          Label
        </label>
        <input
          id="tplbtn-label-input"
          type="text"
          className="page-tplbtn__input"
          aria-label="Configure button label"
          value={label}
          onChange={(event) => {
            const val = event.currentTarget.value
            setLabel(val)
            if (val.trim()) commitProps({ label: val.trim() })
          }}
        />
      </div>

      <div className="page-tplbtn__section">
        <span className="page-tplbtn__field-label">Icon</span>
        <div className="page-tplbtn__icon-grid" role="group" aria-label="Button icon">
          <button
            type="button"
            className={`page-tplbtn__icon-opt${!props.icon ? ' is-active' : ''}`}
            aria-label="No icon"
            onClick={() => commitProps({ icon: undefined })}
          >
            +
          </button>
          {BUTTON_ICONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={`page-tplbtn__icon-opt${props.icon === emoji ? ' is-active' : ''}`}
              aria-label={`Icon ${emoji}`}
              onClick={() => commitProps({ icon: emoji })}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      <div className="page-tplbtn__section">
        <label className="page-tplbtn__checkbox-row">
          <input
            type="checkbox"
            checked={confirmEnabled}
            onChange={(event) => {
              const checked = event.currentTarget.checked
              setConfirmEnabled(checked)
              commitProps({ confirmMessage: checked ? confirmText.trim() || 'Run this action?' : undefined })
            }}
          />
          <span>Require confirmation before running</span>
        </label>
        {confirmEnabled ? (
          <input
            type="text"
            className="page-tplbtn__input"
            aria-label="Confirmation prompt"
            placeholder="Confirmation message…"
            value={confirmText}
            onChange={(event) => {
              const val = event.currentTarget.value
              setConfirmText(val)
              commitProps({ confirmMessage: val.trim() || undefined })
            }}
          />
        ) : null}
      </div>

      <div className="page-tplbtn__section">
        <div className="page-tplbtn__steps-head">
          <span className="page-tplbtn__field-label">Steps ({steps.length})</span>
        </div>

        {steps.length === 0 && props.content.length > 0 ? (
          <p className="page-tplbtn__legacy-note">
            Running {props.content.length} saved block{props.content.length === 1 ? '' : 's'}. Add a step below to
            customize actions visually.
          </p>
        ) : null}

        <div className="page-tplbtn__steps-list">
          {steps.map((step, index) => (
            <div key={step.id} className="page-tplbtn__step-card" data-step-type={step.type}>
              <div className="page-tplbtn__step-head">
                <span className="page-tplbtn__step-name">
                  {index + 1}. {STEP_LABELS[step.type]}
                </span>
                <div className="page-tplbtn__step-controls">
                  <button
                    type="button"
                    aria-label={`Move step ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => moveStep(index, index - 1)}
                  >
                    <ArrowUp size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move step ${index + 1} down`}
                    disabled={index === steps.length - 1}
                    onClick={() => moveStep(index, index + 1)}
                  >
                    <ArrowDown size={12} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Remove step ${index + 1}`} onClick={() => removeStep(index)}>
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {step.type === 'insertBlocks' ? (
                <div className="page-tplbtn__step-body">
                  {step.blocks.map((block, blockIdx) => (
                    <div key={block.id} className="page-tplbtn__block-row">
                      <select
                        className="page-tplbtn__select"
                        aria-label={`Block ${blockIdx + 1} type`}
                        value={block.kind}
                        onChange={(event) => {
                          const kind = event.currentTarget.value as BlockTemplateKind
                          const nextBlocks: BlockTemplateItem[] = step.blocks.map((b, bi) =>
                            bi === blockIdx ? { ...b, kind } : b,
                          )
                          updateStepAt(index, { ...step, blocks: nextBlocks })
                        }}
                      >
                        {BLOCK_TEMPLATE_KINDS.map((kind) => (
                          <option key={kind} value={kind}>
                            {BLOCK_TEMPLATE_LABELS[kind]}
                          </option>
                        ))}
                      </select>
                      {block.kind !== 'divider' ? (
                        <input
                          type="text"
                          className="page-tplbtn__input page-tplbtn__input--compact"
                          aria-label={`Block ${blockIdx + 1} text`}
                          placeholder="Text…"
                          value={block.text ?? ''}
                          onChange={(event) => {
                            const text = event.currentTarget.value
                            const nextBlocks = step.blocks.map((b, bi) => (bi === blockIdx ? { ...b, text } : b))
                            updateStepAt(index, { ...step, blocks: nextBlocks })
                          }}
                        />
                      ) : null}
                      <button
                        type="button"
                        className="page-tplbtn__mini-btn"
                        aria-label={`Remove block ${blockIdx + 1}`}
                        onClick={() => {
                          updateStepAt(index, {
                            ...step,
                            blocks: step.blocks.filter((_, bi) => bi !== blockIdx),
                          })
                        }}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="page-tplbtn__add-inline"
                    onClick={() => {
                      updateStepAt(index, {
                        ...step,
                        blocks: [...step.blocks, { id: newStepId('blk'), kind: 'paragraph', text: '' }],
                      })
                    }}
                  >
                    <Plus size={12} aria-hidden="true" />
                    <span>Add block</span>
                  </button>
                </div>
              ) : null}

              {step.type === 'openUrl' ? (
                <div className="page-tplbtn__step-body">
                  <input
                    type="url"
                    className="page-tplbtn__input"
                    aria-label={`Step ${index + 1} URL`}
                    placeholder="https://example.com"
                    value={step.url}
                    onChange={(event) => updateStepAt(index, { ...step, url: event.currentTarget.value })}
                  />
                  {step.url.trim().length > 0 && !isSafeButtonHttpUrl(step.url) ? (
                    <span className="page-tplbtn__warn" role="status">
                      Only http:// or https:// URLs are allowed.
                    </span>
                  ) : null}
                </div>
              ) : null}

              {step.type === 'openPage' ? (
                <div className="page-tplbtn__step-body">
                  <input
                    type="text"
                    className="page-tplbtn__input"
                    aria-label={`Step ${index + 1} page ID`}
                    placeholder="Page ID"
                    value={step.pageId}
                    onChange={(event) => updateStepAt(index, { ...step, pageId: event.currentTarget.value })}
                  />
                  {!hasPageHost ? (
                    <span className="page-tplbtn__hint">Requires page host to navigate on click.</span>
                  ) : null}
                </div>
              ) : null}

              {step.type === 'addDatabaseRow' ? (
                <div className="page-tplbtn__step-body">
                  <input
                    type="text"
                    className="page-tplbtn__input"
                    aria-label={`Step ${index + 1} database ID`}
                    placeholder="Database ID"
                    value={step.databaseId}
                    onChange={(event) => updateStepAt(index, { ...step, databaseId: event.currentTarget.value })}
                  />
                  <input
                    type="text"
                    className="page-tplbtn__input"
                    aria-label={`Step ${index + 1} row title`}
                    placeholder="New row title (optional)"
                    value={step.title ?? ''}
                    onChange={(event) => updateStepAt(index, { ...step, title: event.currentTarget.value })}
                  />
                  {!hasDatabaseHost ? (
                    <span className="page-tplbtn__hint">Requires database host to create rows.</span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="page-tplbtn__add-step-bar">
          {(['insertBlocks', 'openUrl', 'openPage', 'addDatabaseRow'] as const).map((type) => (
            <button key={type} type="button" className="page-tplbtn__add-step-btn" onClick={() => addStep(type)}>
              <Plus size={12} aria-hidden="true" />
              <span>{STEP_LABELS[type]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
