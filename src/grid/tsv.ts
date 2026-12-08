/**
 * Excel 剪贴板 TSV 解析状态机（PLAN §4）：
 * - 双引号包裹字段，"" 表示一个引号；
 * - 引号内的 \t / \n / CRLF 属于字段内容；
 * - 末尾单个换行不产生空行。
 */
export function parseTsv(text: string): string[][] {
  if (text.length === 0) {
    return [];
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let atFieldStart = true;
  let endedWithRowBreak = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else if (char === "\r") {
        if (text[index + 1] === "\n") {
          index += 1;
        }
        field += "\n";
      } else {
        field += char;
      }
      endedWithRowBreak = false;
      continue;
    }

    if (atFieldStart && char === '"') {
      inQuotes = true;
      atFieldStart = false;
      endedWithRowBreak = false;
      continue;
    }

    if (char === "\t") {
      row.push(field);
      field = "";
      atFieldStart = true;
      endedWithRowBreak = false;
      continue;
    }

    if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      atFieldStart = true;
      endedWithRowBreak = true;
      continue;
    }

    field += char;
    atFieldStart = false;
    endedWithRowBreak = false;
  }

  if (!endedWithRowBreak) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}
