/**
 * A table cell holds a record, not prose, so the browser must not underline it: at rest a table read as a page
 * full of red squiggles ("Priya Raman", "Tom Okafo", "cutover") on every cell. Spellcheck is off for the whole
 * table, and the flag lives on the table wrapper rather than on the cells.
 *
 * It cannot live on a cell: the cells are the editor's content DOM, so ProseMirror reads an attribute change
 * there as a foreign mutation and redraws the cell, dropping the flag again. Until a cell has an edit mode of
 * its own, the table simply does not spellcheck.
 */
export function attachCellSpellcheck(root: HTMLElement): () => void {
  root.setAttribute('spellcheck', 'false')
  return () => root.removeAttribute('spellcheck')
}
