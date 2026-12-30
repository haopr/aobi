function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readDestination(source, start) {
  let i = start;
  while (source[i] === " ") i += 1;
  if (source[i] === "<") {
    const end = source.indexOf(">", i + 1);
    if (end === -1) return null;
    return { dest: source.slice(i + 1, end), next: end + 1 };
  }
  let dest = "";
  while (i < source.length && source[i] !== ")" && source[i] !== " " && !(source[i] === "=" && /\d/.test(source[i + 1] || ""))) {
    dest += source[i];
    i += 1;
  }
  return dest ? { dest, next: i } : null;
}

function parseImageAt(source, start) {
  if (source[start] !== "!" || source[start + 1] !== "[") return null;
  const altEnd = source.indexOf("]", start + 2);
  if (altEnd === -1 || source[altEnd + 1] !== "(") return null;
  const parsed = readDestination(source, altEnd + 2);
  if (!parsed) return null;
  let i = parsed.next;
  let width = "";
  let title = "";
  while (source[i] === " ") i += 1;
  if (source[i] === "=") {
    const match = source.slice(i).match(/^=\s*([0-9.]+%?)/);
    if (match) {
      width = match[1];
      i += match[0].length;
    }
  }
  while (source[i] === " ") i += 1;
  if (source[i] === '"') {
    const end = source.indexOf('"', i + 1);
    if (end !== -1) {
      title = source.slice(i + 1, end);
      i = end + 1;
    }
  }
  while (source[i] === " ") i += 1;
  if (source[i] !== ")") return null;
  if (!width && /^w=/.test(title)) {
    width = title.slice(2);
  }
  return {
    alt: source.slice(start + 2, altEnd),
    dest: parsed.dest,
    width,
    next: i + 1,
  };
}

function parseLinkAt(source, start) {
  if (source[start] !== "[") return null;
  let depth = 0;
  let i = start;
  for (; i < source.length; i += 1) {
    if (source[i] === "[") depth += 1;
    if (source[i] === "]") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  if (depth !== 0 || source[i + 1] !== "(") return null;
  const parsed = readDestination(source, i + 2);
  if (!parsed) return null;
  let j = parsed.next;
  while (source[j] === " ") j += 1;
  if (source[j] === '"') {
    const end = source.indexOf('"', j + 1);
    if (end !== -1) j = end + 1;
  }
  while (source[j] === " ") j += 1;
  if (source[j] !== ")") return null;
  return {
    text: source.slice(start + 1, i),
    dest: parsed.dest,
    next: j + 1,
  };
}

function imageHtml(image) {
  const title = image.width ? ` title="w=${escapeHtml(image.width)}"` : "";
  return `<img src="${escapeHtml(image.dest)}" alt="${escapeHtml(image.alt)}"${title}>`;
}

function renderInline(text) {
  const source = String(text || "");
  let html = "";
  let i = 0;
  while (i < source.length) {
    if (source[i] === "!" && source[i + 1] === "[") {
      const image = parseImageAt(source, i);
      if (image) {
        html += imageHtml(image);
        i = image.next;
        continue;
      }
    }

    if (source[i] === "[") {
      const image = parseImageAt(source, i + 1);
      if (image && source[image.next] === "]" && source[image.next + 1] === "(") {
        const link = parseLinkAt(source, i);
        if (link) {
          html += `<a href="${escapeHtml(link.dest)}" target="_blank" rel="noopener">${imageHtml(image)}</a>`;
          i = link.next;
          continue;
        }
      }
      const link = parseLinkAt(source, i);
      if (link) {
        html += `<a href="${escapeHtml(link.dest)}" target="_blank" rel="noopener">${renderInline(link.text)}</a>`;
        i = link.next;
        continue;
      }
    }

    if (source[i] === "<") {
      const auto = source.slice(i).match(/^<(https?:\/\/[^>]+)>/);
      if (auto) {
        html += `<a href="${escapeHtml(auto[1])}" target="_blank" rel="noopener">${escapeHtml(auto[1])}</a>`;
        i += auto[0].length;
        continue;
      }
    }

    if (source[i] === "`") {
      const end = source.indexOf("`", i + 1);
      if (end !== -1) {
        html += `<code>${escapeHtml(source.slice(i + 1, end))}</code>`;
        i = end + 1;
        continue;
      }
    }

    if (source.startsWith("**", i)) {
      const end = source.indexOf("**", i + 2);
      if (end !== -1) {
        html += `<strong>${renderInline(source.slice(i + 2, end))}</strong>`;
        i = end + 2;
        continue;
      }
    }

    if (source[i] === "*" && source[i + 1] !== "*") {
      const end = source.indexOf("*", i + 1);
      if (end !== -1) {
        html += `<em>${renderInline(source.slice(i + 1, end))}</em>`;
        i = end + 1;
        continue;
      }
    }

    html += escapeHtml(source[i]);
    i += 1;
  }
  return html;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableRow(line) {
  return /^\s*\|/.test(line);
}

function renderMarkdown(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (/^<!--[\s\S]*-->$/.test(line.trim())) {
      html.push(line.trim());
      i += 1;
      continue;
    }

    if (/^<(div|p|iframe|table|section)\b/i.test(line.trim())) {
      html.push(line);
      i += 1;
      continue;
    }

    if (/^```/.test(line)) {
      const fence = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) {
        fence.push(lines[i]);
        i += 1;
      }
      i += 1;
      html.push(`<pre><code>${escapeHtml(fence.join("\n"))}</code></pre>`);
      continue;
    }

    if (/^---+$/.test(line.trim()) || /^\*\*\*+$/.test(line.trim())) {
      html.push("<hr>");
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      html.push(`<h${heading[1].length}>${renderInline(heading[2])}</h${heading[1].length}>`);
      i += 1;
      continue;
    }

    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      html.push("<table><thead><tr>" + headers.map((cell) => `<th>${renderInline(cell)}</th>`).join("") + "</tr></thead><tbody>");
      for (const row of rows) {
        html.push("<tr>" + row.map((cell) => `<td>${renderInline(cell)}</td>`).join("") + "</tr>");
      }
      html.push("</tbody></table>");
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      html.push(`<blockquote>${renderMarkdown(quote.join("\n"))}</blockquote>`);
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      html.push("<ul>");
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        html.push(`<li>${renderInline(lines[i].replace(/^\s*[-*]\s+/, ""))}</li>`);
        i += 1;
      }
      html.push("</ul>");
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      html.push("<ol>");
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        html.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
        i += 1;
      }
      html.push("</ol>");
      continue;
    }

    const para = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i]) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !isTableRow(lines[i])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    html.push(`<p>${para.map(renderInline).join("<br>")}</p>`);
  }

  return html.join("\n");
}

export { renderMarkdown, escapeHtml };
