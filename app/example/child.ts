import type { JSONContent } from '@tiptap/core'

/** The child page the example's page block points at: short, but a real page with its own body. */
export const childPageDoc: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Cutover runbook' }] },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'The order the cutover runs in, and who has to be awake for each step. This page is here because a page block that points at nothing is a promise, not a link.',
        },
      ],
    },
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Freeze writes to the old warehouse.' }] }],
        },
        {
          type: 'taskItem',
          attrs: { checked: false },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Run the reconciliation job and compare counts.' }] },
          ],
        },
        {
          type: 'taskItem',
          attrs: { checked: false },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Switch the dashboards and watch the error rate for an hour.' }],
            },
          ],
        },
      ],
    },
  ],
}
