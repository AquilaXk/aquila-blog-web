type ParsedCsvRow = { cells: string[]; valid: boolean; hasUnquotedCommaSpace: boolean }

const consumeQuotedStep = (
  source: string,
  index: number
): { char: string; nextIndex: number; stillQuoted: boolean } => {
  if (source[index] === '"' && source[index + 1] === '"') {
    return { char: '"', nextIndex: index + 1, stillQuoted: true }
  }
  if (source[index] === '"') {
    return { char: "", nextIndex: index, stillQuoted: false }
  }
  return { char: source[index]!, nextIndex: index, stillQuoted: true }
}

const parseCsvRow = (line: string): ParsedCsvRow => {
  const cells: string[] = []
  let current = ""
  let inQuotes = false
  let hasUnquotedCommaSpace = false
  let cursor = 0
  while (cursor < line.length) {
    const ch = line[cursor]!
    if (inQuotes) {
      const step = consumeQuotedStep(line, cursor)
      current += step.char
      inQuotes = step.stillQuoted
      cursor = step.nextIndex + 1
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === ",") {
      if (line[cursor + 1] === " ") hasUnquotedCommaSpace = true
      cells.push(current)
      current = ""
    } else {
      current += ch
    }
    cursor += 1
  }
  cells.push(current)
  return { cells, valid: !inQuotes, hasUnquotedCommaSpace }
}

const consumeWhitespaceRun = (text: string, start: number): { end: number; hasNewline: boolean } => {
  let end = start
  let hasNewline = false
  while (end < text.length && /\s/.test(text[end]!)) {
    if (text[end] === "\n") hasNewline = true
    end += 1
  }
  return { end, hasNewline }
}

const normalizeTsvCell = (cell: string): string => {
  if (!cell.includes("\n")) return cell
  let out = ""
  let cursor = 0
  while (cursor < cell.length) {
    const ws = consumeWhitespaceRun(cell, cursor)
    if (ws.end > cursor) {
      out += ws.hasNewline ? " " : cell.slice(cursor, ws.end)
      cursor = ws.end
      continue
    }
    out += cell[cursor]!
    cursor += 1
  }
  return out
}

const parseTsvRows = (text: string): string[][] => {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ""
  let inQuotes = false
  let cursor = 0
  while (cursor < text.length) {
    const ch = text[cursor]!
    if (inQuotes) {
      const step = consumeQuotedStep(text, cursor)
      currentCell += step.char
      inQuotes = step.stillQuoted
      cursor = step.nextIndex + 1
      continue
    }
    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true
    } else if (ch === "\t") {
      currentRow.push(normalizeTsvCell(currentCell))
      currentCell = ""
    } else if (ch === "\n") {
      currentRow.push(normalizeTsvCell(currentCell))
      rows.push(currentRow)
      currentRow = []
      currentCell = ""
    } else {
      currentCell += ch
    }
    cursor += 1
  }
  currentRow.push(normalizeTsvCell(currentCell))
  rows.push(currentRow)
  return rows
}

const isProseSentenceLine = (line: string): boolean => {
  if (line.includes(", ")) return true
  const lastChar = line.trimEnd().at(-1)
  return lastChar === "." || lastChar === "!" || lastChar === "?"
}

export const splitPastedTableRows = (trimmedText: string): string[][] => {
  if (trimmedText.includes("\t")) return parseTsvRows(trimmedText)
  const lines = trimmedText.split("\n")
  if (lines.length >= 2 && lines.every((line) => line.trim().length > 0 && line.includes(","))) {
    const parsedRows = lines.map(parseCsvRow)
    const expectedCols = parsedRows[0]?.cells.length ?? 0
    const isStructuredCsv =
      expectedCols >= 2 &&
      parsedRows.every((row) => row.valid && row.cells.length === expectedCols && !row.hasUnquotedCommaSpace)
    return isStructuredCsv ? parsedRows.map((row) => row.cells) : [[trimmedText]]
  }
  if (lines.some(isProseSentenceLine)) return [[trimmedText]]
  return lines.map((line) => [line])
}
