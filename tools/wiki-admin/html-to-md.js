function assetPathFromSrc(src) {
  const value = String(src || "");
  const local = value.match(/\/wiki-assets\/(.+)$/);
  if (local) {
    return `.topwrite/assets/${decodeURIComponent(local[1])}`;
  }
  return value;
}

function imageMarkdown(img) {
  const src = assetPathFromSrc(img.getAttribute("src") || "");
  const width = img.getAttribute("width") || (img.getAttribute("title") || "").replace(/^w=/, "");
  const styleWidth = (img.getAttribute("style") || "").match(/width:\s*([0-9.]+%)/);
  const size = width || (styleWidth ? styleWidth[1] : "");
  const needsAngle = /[\s()]/.test(src);
  const dest = needsAngle ? `<${src}>` : src;
  return size ? `![](${dest} =${size})` : `![](${dest})`;
}

function inlineMarkdown(node) {
  if (!node) return "";
  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue.replace(/\u00a0/g, " ");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return "";
  }
  const tag = node.tagName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "img") return imageMarkdown(node);
  if (tag === "strong" || tag === "b") return `**${childrenInline(node)}**`;
  if (tag === "em" || tag === "i") return `*${childrenInline(node)}*`;
  if (tag === "code") return `\`${node.textContent}\``;
  if (tag === "a") {
    if (node.classList.contains("tt-link-card")) {
      return `::link[${node.textContent.trim()}]{url="${node.getAttribute("href") || ""}"}`;
    }
    const inner = childrenInline(node);
    const href = node.getAttribute("href") || "";
    if (/^https?:\/\//.test(href) && node.textContent === href) {
      return `<${href}>`;
    }
    return `[${inner}](${href})`;
  }
  return childrenInline(node);
}

function childrenInline(node) {
  return Array.from(node.childNodes).map(inlineMarkdown).join("");
}

function tableMarkdown(table) {
  const rows = Array.from(table.querySelectorAll("tr")).map((tr) =>
    Array.from(tr.children).map((cell) => childrenInline(cell).replace(/\n+/g, " ").trim())
  );
  if (!rows.length) return "";
  const width = Math.max(...rows.map((row) => row.length));
  const normalized = rows.map((row) => {
    const next = row.slice();
    while (next.length < width) next.push("");
    return next;
  });
  const header = normalized[0];
  const sep = header.map(() => "---");
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${sep.join(" | ")} |`,
    ...normalized.slice(1).map((row) => `| ${row.join(" | ")} |`),
  ];
  return lines.join("\n");
}

function alertMarkdown(node) {
  const type = ["danger", "info", "warning", "success", "tip"].find((name) => node.classList.contains(`tt-${name}`)) || "info";
  const body = blockMarkdown(node).trim() || node.textContent.trim();
  return body
    .split("\n")
    .map((line, index) => (index === 0 ? `> [${type}] ${line}` : `> ${line}`))
    .join("\n");
}

function blockMarkdown(node) {
  const blocks = [];
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.nodeValue.replace(/\u00a0/g, " ").trim();
      if (text) blocks.push(text);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = child.tagName.toLowerCase();
    if (child.classList.contains("tt-bilibili")) {
      const iframe = child.querySelector("iframe");
      const src = iframe ? iframe.getAttribute("src") || "" : "";
      const bvid = (src.match(/BV[0-9A-Za-z]+/) || [])[0];
      blocks.push(bvid ? "```[bilibili]\nhttps://www.bilibili.com/video/" + bvid + "\n```" : "");
      continue;
    }
    if (child.classList.contains("tt-alert")) {
      blocks.push(alertMarkdown(child));
      continue;
    }
    if (child.classList.contains("tt-link-card") || (tag === "p" && child.querySelector(".tt-link-card"))) {
      const card = child.classList.contains("tt-link-card") ? child : child.querySelector(".tt-link-card");
      blocks.push(`::link[${card.textContent.trim()}]{url="${card.getAttribute("href") || ""}"}`);
      continue;
    }
    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
      blocks.push(`${"#".repeat(Number(tag[1]))} ${childrenInline(child).trim()}`);
      continue;
    }
    if (tag === "hr") {
      blocks.push("***");
      continue;
    }
    if (tag === "ul") {
      blocks.push(Array.from(child.children).map((item) => `* ${childrenInline(item).trim()}`).join("\n"));
      continue;
    }
    if (tag === "ol") {
      blocks.push(Array.from(child.children).map((item, index) => `${index + 1}. ${childrenInline(item).trim()}`).join("\n"));
      continue;
    }
    if (tag === "table") {
      blocks.push(tableMarkdown(child));
      continue;
    }
    if (tag === "blockquote") {
      blocks.push(
        blockMarkdown(child)
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n")
      );
      continue;
    }
    if (tag === "pre") {
      blocks.push("```\n" + child.textContent.replace(/\n$/, "") + "\n```");
      continue;
    }
    if (child.classList.contains("tt-spacer")) {
      blocks.push("^");
      continue;
    }
    if (tag === "p" || tag === "div") {
      const text = childrenInline(child).trim();
      if (child.classList.contains("tt-center")) {
        blocks.push(`:-: ${text}`);
      } else if (child.classList.contains("tt-right")) {
        blocks.push(`--: ${text}`);
      } else if (text) {
        blocks.push(text);
      } else if (tag === "div") {
        const nested = blockMarkdown(child).trim();
        if (nested) blocks.push(nested);
      }
      continue;
    }
    const fallback = childrenInline(child).trim();
    if (fallback) blocks.push(fallback);
  }
  return blocks.join("\n\n");
}

function htmlToMarkdown(root) {
  return `${blockMarkdown(root).replace(/\n{3,}/g, "\n\n").trim()}\n`;
}
