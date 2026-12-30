import { createServer } from "node:http";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMarkdown } from "./wiki-markdown.mjs";

const require = createRequire(import.meta.url);
const { before, after } = require("../plugins/honkit-plugin-aobi/transform.js");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wikiDir = path.join(root, "wiki");
const assetsDir = path.join(wikiDir, ".topwrite", "assets");
const summaryPath = path.join(wikiDir, "SUMMARY.md");
const uiDir = path.join(root, "tools", "wiki-admin");
const host = "127.0.0.1";
const port = Number(process.env.WIKI_ADMIN_PORT || 4177);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function send(res, status, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body ?? "");
  res.writeHead(status, {
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), { "Content-Type": "application/json; charset=utf-8" });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function safeWikiFile(name) {
  const base = path.basename(String(name || ""));
  if (!base || base !== name || base.includes("..") || !base.endsWith(".md")) {
    throw new Error("页面文件名不合法。");
  }
  return base;
}

function safeAssetName(name) {
  const base = path.basename(String(name || "")).replace(/[\\/]/g, "");
  if (!base || base === "." || base === ".." || base.startsWith(".")) {
    throw new Error("图片文件名不合法。");
  }
  return base;
}

function parseSummary(text) {
  const sections = [];
  let current = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const heading = line.match(/^##\s+(.+)$/);
    const item = line.match(/^\*\s+\[([^\]]+)\]\(([^)]+)\)\s*$/);
    if (heading) {
      current = { title: heading[1].trim(), items: [] };
      sections.push(current);
      continue;
    }
    if (item) {
      if (!current) {
        current = { title: "未分组", items: [] };
        sections.push(current);
      }
      current.items.push({ title: item[1], file: item[2] });
    }
  }
  return sections;
}

function stringifySummary(sections) {
  return (
    sections
      .map((section) => {
        const lines = [`## ${section.title}`];
        for (const item of section.items) {
          lines.push(`* [${item.title}](${item.file})`);
        }
        return lines.join("\n");
      })
      .join("\n\n") + "\n\n"
  );
}

function listMarkdownFiles() {
  return fs
    .readdirSync(wikiDir)
    .filter((name) => name.endsWith(".md") && name !== "SUMMARY.md")
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
}

function todayStamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

function touchModified(markdown) {
  const stamp = todayStamp();
  if (/本页最后(修改|更新)时间：\d{8}/.test(markdown)) {
    return markdown.replace(/本页最后(修改|更新)时间：\d{8}/g, `本页最后$1时间：${stamp}`);
  }
  return `${markdown.replace(/\s*$/, "")}\n\n--: 本页最后修改时间：${stamp}\n`;
}

function rewritePreviewHtml(html) {
  return html.replace(/(src|href)="\.topwrite\/assets\/([^"]+)"/g, (_, attr, name) => {
    return `${attr}="/wiki-assets/${encodeURIComponent(name)}"`;
  });
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/summary") {
    const text = fs.readFileSync(summaryPath, "utf8");
    sendJson(res, 200, { text, sections: parseSummary(text), files: listMarkdownFiles() });
    return;
  }

  if (req.method === "PUT" && url.pathname === "/api/summary") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    if (!Array.isArray(body.sections)) {
      throw new Error("目录数据不完整。");
    }
    fs.writeFileSync(summaryPath, stringifySummary(body.sections));
    sendJson(res, 200, { ok: true, sections: body.sections });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/page") {
    const file = safeWikiFile(url.searchParams.get("file"));
    const full = path.join(wikiDir, file);
    if (!fs.existsSync(full)) {
      sendJson(res, 404, { error: "页面不存在。" });
      return;
    }
    sendJson(res, 200, { file, markdown: fs.readFileSync(full, "utf8") });
    return;
  }

  if (req.method === "PUT" && url.pathname === "/api/page") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const file = safeWikiFile(body.file);
    const markdown = touchModified(String(body.markdown ?? ""));
    fs.writeFileSync(path.join(wikiDir, file), markdown);
    sendJson(res, 200, { ok: true, file, markdown });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/page") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const title = String(body.title || "").trim();
    const sectionTitle = String(body.section || "").trim();
    let file = String(body.file || "").trim();
    if (!title) {
      throw new Error("请填写页面标题。");
    }
    if (!file) {
      file = `${title.replace(/[\\/:*?"<>|]/g, "").trim() || "untitled"}.md`;
    }
    if (!file.endsWith(".md")) {
      file += ".md";
    }
    file = safeWikiFile(file);
    const full = path.join(wikiDir, file);
    if (fs.existsSync(full)) {
      throw new Error("同名页面已经存在。");
    }
    const markdown = `${title}\n\n在这里写下新的仓库内容。\n\n--: 本页最后修改时间：${todayStamp()}\n`;
    fs.writeFileSync(full, markdown);

    const sections = parseSummary(fs.readFileSync(summaryPath, "utf8"));
    let section = sections.find((item) => item.title === sectionTitle) || sections[sections.length - 1];
    if (!section) {
      section = { title: sectionTitle || "其他", items: [] };
      sections.push(section);
    }
    section.items.push({ title, file });
    fs.writeFileSync(summaryPath, stringifySummary(sections));
    sendJson(res, 200, { ok: true, file, markdown, sections });
    return;
  }

  if (req.method === "DELETE" && url.pathname === "/api/page") {
    const file = safeWikiFile(url.searchParams.get("file"));
    const full = path.join(wikiDir, file);
    if (fs.existsSync(full)) {
      fs.unlinkSync(full);
    }
    const sections = parseSummary(fs.readFileSync(summaryPath, "utf8")).map((section) => ({
      ...section,
      items: section.items.filter((item) => item.file !== file),
    }));
    fs.writeFileSync(summaryPath, stringifySummary(sections));
    sendJson(res, 200, { ok: true, sections });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/preview") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const html = rewritePreviewHtml(after(renderMarkdown(before(String(body.markdown || "")))));
    sendJson(res, 200, { html });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/assets") {
    const files = fs
      .readdirSync(assetsDir)
      .filter((name) => name !== ".DS_Store")
      .map((name) => {
        const full = path.join(assetsDir, name);
        const stat = fs.statSync(full);
        return stat.isFile()
          ? { name, size: stat.size, mtime: stat.mtimeMs, url: `/wiki-assets/${encodeURIComponent(name)}` }
          : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.mtime - a.mtime);
    sendJson(res, 200, { files });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/assets") {
    const rawName = decodeURIComponent(req.headers["x-filename"] || "upload.bin");
    const original = safeAssetName(rawName);
    const ext = path.extname(original) || ".png";
    const stem = path.basename(original, ext).replace(/[^\w.\u4e00-\u9fff-]+/g, "_") || "image";
    let name = `${stem}${ext}`;
    let index = 1;
    while (fs.existsSync(path.join(assetsDir, name))) {
      name = `${stem}_${index}${ext}`;
      index += 1;
    }
    const buffer = await readBody(req);
    if (!buffer.length) {
      throw new Error("没有收到图片内容。");
    }
    fs.writeFileSync(path.join(assetsDir, name), buffer);
    sendJson(res, 200, {
      ok: true,
      name,
      markdown: `![](.topwrite/assets/${name})`,
      url: `/wiki-assets/${encodeURIComponent(name)}`,
    });
    return;
  }

  sendJson(res, 404, { error: "接口不存在。" });
}

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    send(res, 404, "Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  send(res, 200, fs.readFileSync(filePath), { "Content-Type": MIME[ext] || "application/octet-stream" });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${host}:${port}`);

    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }

    if (url.pathname.startsWith("/wiki-assets/")) {
      const name = safeAssetName(decodeURIComponent(url.pathname.slice("/wiki-assets/".length)));
      serveFile(res, path.join(assetsDir, name));
      return;
    }

    const relative = url.pathname === "/" ? "/index.html" : url.pathname;
    const filePath = path.normalize(path.join(uiDir, relative));
    if (!filePath.startsWith(uiDir)) {
      send(res, 403, "Forbidden");
      return;
    }
    serveFile(res, filePath);
  } catch (error) {
    sendJson(res, 400, { error: error.message || "请求失败。" });
  }
});

server.listen(port, host, () => {
  const url = `http://${host}:${port}/`;
  console.log(`奥比岛仓库 Wiki 管理台已启动：${url}`);
  if (process.platform === "darwin") {
    execFile("open", [url]);
  }
});
