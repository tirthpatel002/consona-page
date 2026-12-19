import { blockPlugin, defineBlock, turnIntoEmbed } from '../../editor/core'
import { Equation, renderLatex } from './Equation'
import { InlineEquation, INLINE_EQUATION_INPUT_REGEX, inlineEquationPlugin } from './inline'
import { equationSchema, equationTemplate, type EquationProps } from './model'
import 'katex/dist/katex.min.css'
import './equation.css'

/** Equation block (C1): LaTeX source edited inline with live KaTeX preview, rendered with KaTeX. */
export const equationBlock = defineBlock<EquationProps>({
  type: 'equation',
  title: 'Equation',
  description: 'KaTeX math equation',
  keywords: ['math', 'katex', 'latex', 'formula'],
  schema: equationSchema,
  template: equationTemplate,
  ops: {
    write: true,
    hint: 'props.latex is KaTeX/LaTeX source',
    brief: (props) => (props.latex.trim() === '' ? 'empty equation' : props.latex.trim().slice(0, 80)),
  },
  render: (props, { editable, update }) => (
    <Equation latex={props.latex} onEdit={editable ? (next) => update({ latex: next }) : undefined} />
  ),
})

export const equationPlugin = blockPlugin(equationBlock, { turnInto: [turnIntoEmbed(equationBlock, 'latex')] })
export { InlineEquation, INLINE_EQUATION_INPUT_REGEX, inlineEquationPlugin, renderLatex }
