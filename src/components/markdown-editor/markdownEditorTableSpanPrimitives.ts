import type { MarkdownTableCellLayout } from "../../libs/markdown/tableMetadata"

export const toOptionalSpan = (span: number): number | undefined => (span > 1 ? span : undefined)

export const compactCellLayoutEntry = (cell: MarkdownTableCellLayout | null | undefined): MarkdownTableCellLayout | null => {
  if (!cell) return null
  const next: MarkdownTableCellLayout = {}
  if (cell.align) next.align = cell.align
  if (cell.backgroundColor) next.backgroundColor = cell.backgroundColor
  if (cell.header !== undefined) next.header = cell.header
  if (cell.colspan && cell.colspan > 1) next.colspan = cell.colspan
  if (cell.rowspan && cell.rowspan > 1) next.rowspan = cell.rowspan
  if (cell.hidden === true) next.hidden = true
  return Object.keys(next).length > 0 ? next : null
}

export const stripClonedRowCellSpan = (cell: MarkdownTableCellLayout | null | undefined): MarkdownTableCellLayout | null =>
  cell ? compactCellLayoutEntry({ ...cell, rowspan: undefined, hidden: undefined }) : null

export const stripClonedColumnCellSpan = (cell: MarkdownTableCellLayout | null | undefined): MarkdownTableCellLayout | null =>
  cell ? compactCellLayoutEntry({ ...cell, colspan: undefined, hidden: undefined }) : null

export const isVerticalSpanAnchor = (
  cell: MarkdownTableCellLayout | null | undefined
): cell is MarkdownTableCellLayout & { rowspan: number } =>
  Boolean(cell && !cell.hidden && cell.rowspan && cell.rowspan > 1)

export const isHorizontalSpanAnchor = (
  cell: MarkdownTableCellLayout | null | undefined
): cell is MarkdownTableCellLayout & { colspan: number } =>
  Boolean(cell && !cell.hidden && cell.colspan && cell.colspan > 1)

const clampBoundedSpan = (span: number, maxBound: number | undefined): number =>
  maxBound === undefined ? span : Math.max(1, Math.min(span, maxBound))

const expandRowSpanInCellIfCrossing = (
  row: Array<MarkdownTableCellLayout | null>, r: number, c: number,
  insertTableRow: number, maxBodyRows: number | undefined, maxCols: number | undefined, coveredCols: Set<number>
) => {
  const cell = row[c]
  if (!isVerticalSpanAnchor(cell)) return
  const effective = clampBoundedSpan(cell.rowspan, maxBodyRows === undefined ? undefined : maxBodyRows + 1 - r)
  if (r + effective <= insertTableRow) {
    if (effective !== cell.rowspan) row[c] = compactCellLayoutEntry({ ...cell, rowspan: toOptionalSpan(effective) })
    return
  }
  row[c] = compactCellLayoutEntry({ ...cell, rowspan: effective + 1 })
  const spanWidth = clampBoundedSpan(Math.max(1, cell.colspan ?? 1), maxCols === undefined ? undefined : maxCols - c)
  for (let col = c; col < c + spanWidth; col += 1) coveredCols.add(col)
}

export const expandRowSpansCrossingInsertedRow = (
  cells: Array<Array<MarkdownTableCellLayout | null>>, insertTableRow: number, maxBodyRows?: number, maxCols?: number
): Set<number> => {
  const coveredCols = new Set<number>()
  const limit = Math.min(insertTableRow, cells.length)
  for (let r = 0; r < limit; r += 1) {
    const row = cells[r]
    if (!row) continue
    const colLimit = maxCols !== undefined ? Math.min(row.length, maxCols) : row.length
    for (let c = 0; c < colLimit; c += 1) {
      expandRowSpanInCellIfCrossing(row, r, c, insertTableRow, maxBodyRows, maxCols, coveredCols)
    }
  }
  return coveredCols
}

export const buildCoveredColumnsRow = (coveredCols: ReadonlySet<number>, maxCols?: number): Array<MarkdownTableCellLayout | null> => {
  if (coveredCols.size === 0) return []
  const rawLen = Math.max(...coveredCols) + 1
  const rowLen = maxCols !== undefined ? Math.min(rawLen, maxCols) : rawLen
  return Array.from({ length: rowLen }, (_, col) => (coveredCols.has(col) ? { hidden: true } : null))
}

const expandColSpanInCellIfCrossing = (
  row: Array<MarkdownTableCellLayout | null>, r: number, c: number,
  insertCol: number, maxCols: number | undefined, maxTotalRows: number | undefined, coveredRows: Set<number>
) => {
  const cell = row[c]
  if (!isHorizontalSpanAnchor(cell)) return
  const effective = clampBoundedSpan(cell.colspan, maxCols === undefined ? undefined : maxCols - c)
  if (c + effective <= insertCol) {
    if (effective !== cell.colspan) row[c] = compactCellLayoutEntry({ ...cell, colspan: toOptionalSpan(effective) })
    return
  }
  row[c] = compactCellLayoutEntry({ ...cell, colspan: effective + 1 })
  const spanHeight = clampBoundedSpan(Math.max(1, cell.rowspan ?? 1), maxTotalRows === undefined ? undefined : maxTotalRows - r)
  for (let targetRow = r; targetRow < r + spanHeight; targetRow += 1) coveredRows.add(targetRow)
}

export const expandColSpansCrossingInsertedCol = (
  cells: Array<Array<MarkdownTableCellLayout | null>>, insertCol: number, maxCols?: number, maxTotalRows?: number
): Set<number> => {
  const coveredRows = new Set<number>()
  const rowLimit = maxTotalRows !== undefined ? Math.min(cells.length, maxTotalRows) : cells.length
  for (let r = 0; r < rowLimit; r += 1) {
    const row = cells[r]
    if (!row) continue
    const limit = Math.min(insertCol, row.length)
    for (let c = 0; c < limit; c += 1) {
      expandColSpanInCellIfCrossing(row, r, c, insertCol, maxCols, maxTotalRows, coveredRows)
    }
  }
  return coveredRows
}

const shrinkRowSpanInRowIfCrossing = (
  row: Array<MarkdownTableCellLayout | null>,
  r: number,
  deletedRow: number
) => {
  for (let c = 0; c < row.length; c += 1) {
    const cell = row[c]
    if (isVerticalSpanAnchor(cell) && r + cell.rowspan > deletedRow) {
      const nextSpan = cell.rowspan - 1
      row[c] = compactCellLayoutEntry({ ...cell, rowspan: nextSpan > 1 ? nextSpan : undefined })
    }
  }
}

export const shrinkRowSpansCrossingDeletedRow = (
  cells: Array<Array<MarkdownTableCellLayout | null>>,
  deletedRow: number
) => {
  const limit = Math.min(deletedRow, cells.length)
  for (let r = 0; r < limit; r += 1) {
    const row = cells[r]
    if (row) shrinkRowSpanInRowIfCrossing(row, r, deletedRow)
  }
}

const writeCellAtEnsureBounds = (
  cells: Array<Array<MarkdownTableCellLayout | null>>,
  rowIndex: number,
  colIndex: number,
  value: MarkdownTableCellLayout | null
) => {
  while (cells.length <= rowIndex) cells.push([])
  const row = cells[rowIndex]!
  while (row.length <= colIndex) row.push(null)
  row[colIndex] = value
}

export const promoteDeletedRowAnchors = (
  cells: Array<Array<MarkdownTableCellLayout | null>>,
  deletedRow: number
) => {
  const deletedCells = cells[deletedRow]
  if (!deletedCells) return
  for (let c = 0; c < deletedCells.length; c += 1) {
    const anchor = deletedCells[c]
    if (!isVerticalSpanAnchor(anchor)) continue
    const nextSpan = anchor.rowspan - 1
    const promoted = compactCellLayoutEntry({ ...anchor, rowspan: nextSpan > 1 ? nextSpan : undefined, hidden: undefined })
    if (promoted || deletedRow + 1 < cells.length) writeCellAtEnsureBounds(cells, deletedRow + 1, c, promoted)
  }
}

export const shrinkColSpansCrossingDeletedCol = (
  cells: Array<Array<MarkdownTableCellLayout | null>>,
  deletedCol: number
) => {
  for (const row of cells) {
    const limit = Math.min(deletedCol, row.length)
    for (let c = 0; c < limit; c += 1) {
      const cell = row[c]
      if (isHorizontalSpanAnchor(cell) && c + cell.colspan > deletedCol) {
        const nextSpan = cell.colspan - 1
        row[c] = compactCellLayoutEntry({ ...cell, colspan: nextSpan > 1 ? nextSpan : undefined })
      }
    }
  }
}

export const promoteDeletedColAnchorInRow = (
  cellRow: Array<MarkdownTableCellLayout | null>,
  deletedCol: number
) => {
  const anchor = cellRow[deletedCol]
  if (!isHorizontalSpanAnchor(anchor)) return
  const nextSpan = anchor.colspan - 1
  const promoted = compactCellLayoutEntry({
    ...anchor,
    colspan: nextSpan > 1 ? nextSpan : undefined,
    hidden: undefined,
  })
  if (!promoted && deletedCol + 1 >= cellRow.length) return
  while (cellRow.length <= deletedCol + 1) cellRow.push(null)
  cellRow[deletedCol + 1] = promoted
}

export const clearRowSpansIntersectingRange = (
  cells: Array<Array<MarkdownTableCellLayout | null>>,
  minRow: number,
  maxRow: number
) => {
  for (let r = 0; r <= Math.min(maxRow, cells.length - 1); r += 1) {
    const row = cells[r]
    if (!row) continue
    for (let c = 0; c < row.length; c += 1) {
      const cell = row[c]
      if (cell?.rowspan && cell.rowspan > 1 && r + cell.rowspan - 1 >= minRow) {
        row[c] = compactCellLayoutEntry({ ...cell, rowspan: undefined })
      }
    }
  }
}

export const clearColSpansIntersectingRange = (
  cells: Array<Array<MarkdownTableCellLayout | null>>,
  minCol: number,
  maxCol: number
) => {
  for (const row of cells) {
    for (let c = 0; c <= Math.min(maxCol, row.length - 1); c += 1) {
      const cell = row[c]
      if (cell?.colspan && cell.colspan > 1 && c + cell.colspan - 1 >= minCol) {
        row[c] = compactCellLayoutEntry({ ...cell, colspan: undefined })
      }
    }
  }
}
