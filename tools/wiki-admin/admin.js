const state = {
  sections: [],
  currentFile: "",
  currentTitle: "",
  dirty: false,
  previewTimer: 0,
  syncTimer: 0,
  syncingFromPreview: false,
};

const els = {
  tree: document.querySelector("#pageTree"),
  search: document.querySelector("#searchInput"),
  editor: document.querySelector("#editor"),
  preview: document.querySelector("#preview"),
  title: document.querySelector("#currentTitle"),
  status: document.querySelector("#status"),
  saveBtn: document.querySelector("#saveBtn"),
  newPageBtn: document.querySelector("#newPageBtn"),
  deletePageBtn: document.querySelector("#deletePageBtn"),
  newPageDialog: document.querySelector("#newPageDialog"),
  newPageForm: document.querySelector("#newPageForm"),
  sectionSelect: document.querySelector("#sectionSelect"),
  assetDialog: document.querySelector("#assetDialog"),
  assetGrid: document.querySelector("#assetGrid"),
  assetUpload: document.querySelector("#assetUpload"),
};

async function api(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "请求失败");
  }
  return data;
}

function setStatus(text) {
  els.status.textContent = text;
}

function setDirty(dirty) {
  state.dirty = dirty;
  els.saveBtn.disabled = !state.currentFile;
  if (dirty) {
    setStatus("有未保存的修改");
  }
}

function findTitle(file) {
  for (const section of state.sections) {
    const item = section.items.find((entry) => entry.file === file);
    if (item) {
      return item.title;
    }
  }
  return file;
}

function renderTree() {
  const keyword = els.search.value.trim().toLowerCase();
  els.tree.innerHTML = "";
  for (const section of state.sections) {
    const items = section.items.filter((item) => {
      const hay = `${item.title} ${item.file}`.toLowerCase();
      return !keyword || hay.includes(keyword);
    });
    if (!items.length) {
      continue;
    }
    const wrap = document.createElement("section");
    wrap.className = "section";
    wrap.innerHTML = `<h2>${section.title}</h2>`;
    for (const item of items) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "page-link" + (item.file === state.currentFile ? " active" : "");
      button.textContent = item.title;
      button.addEventListener("click", () => openPage(item.file));
      wrap.appendChild(button);
    }
    els.tree.appendChild(wrap);
  }
}

async function loadSummary() {
  const data = await api("/api/summary");
  state.sections = data.sections;
  els.sectionSelect.innerHTML = data.sections
    .map((section) => `<option value="${section.title}">${section.title}</option>`)
    .join("");
  renderTree();
}

async function renderPreview() {
  if (!state.currentFile) {
    els.preview.innerHTML = "<p>选择页面后会在这里显示预览。</p>";
    return;
  }
  const data = await api("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markdown: els.editor.value }),
  });
  els.preview.innerHTML = data.html;
}

function schedulePreview() {
  if (state.syncingFromPreview) {
    return;
  }
  clearTimeout(state.previewTimer);
  state.previewTimer = setTimeout(() => {
    renderPreview().catch((error) => setStatus(error.message));
  }, 180);
}

function syncPreviewToMarkdown() {
  if (!state.currentFile) {
    return;
  }
  state.syncingFromPreview = true;
  els.editor.value = htmlToMarkdown(els.preview);
  setDirty(true);
  clearTimeout(state.syncTimer);
  state.syncTimer = setTimeout(() => {
    state.syncingFromPreview = false;
  }, 200);
}

async function openPage(file) {
  if (state.dirty && !confirm("当前页面还没保存，确定离开吗？")) {
    return;
  }
  const data = await api(`/api/page?file=${encodeURIComponent(file)}`);
  state.currentFile = data.file;
  state.currentTitle = findTitle(file);
  els.editor.value = data.markdown;
  els.title.textContent = `${state.currentTitle} · ${file}`;
  setDirty(false);
  setStatus("已打开页面");
  renderTree();
  await renderPreview();
}

async function savePage() {
  if (!state.currentFile) {
    return;
  }
  const data = await api("/api/page", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file: state.currentFile, markdown: els.editor.value }),
  });
  els.editor.value = data.markdown;
  setDirty(false);
  setStatus("已保存到本地 wiki 目录");
  await renderPreview();
}

function insertText(text) {
  const start = els.editor.selectionStart;
  const end = els.editor.selectionEnd;
  const value = els.editor.value;
  els.editor.value = value.slice(0, start) + text + value.slice(end);
  els.editor.focus();
  els.editor.selectionStart = els.editor.selectionEnd = start + text.length;
  setDirty(true);
  schedulePreview();
}

async function openAssets() {
  const data = await api("/api/assets");
  els.assetGrid.innerHTML = data.files
    .map(
      (file) =>
        `<button type="button" class="asset-card" data-name="${file.name}"><img src="${file.url}" alt=""><span>${file.name}</span></button>`
    )
    .join("");
  els.assetDialog.showModal();
}

els.search.addEventListener("input", renderTree);
els.editor.addEventListener("input", () => {
  setDirty(true);
  schedulePreview();
});
els.preview.addEventListener("input", syncPreviewToMarkdown);
els.preview.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (link) {
    event.preventDefault();
  }
});
els.saveBtn.addEventListener("click", () => savePage().catch((error) => setStatus(error.message)));
els.newPageBtn.addEventListener("click", () => els.newPageDialog.showModal());
els.deletePageBtn.addEventListener("click", async () => {
  if (!state.currentFile || !confirm(`确定删除 ${state.currentTitle} 吗？`)) {
    return;
  }
  await api(`/api/page?file=${encodeURIComponent(state.currentFile)}`, { method: "DELETE" });
  state.currentFile = "";
  els.editor.value = "";
  els.title.textContent = "请选择页面";
  setDirty(false);
  await loadSummary();
  setStatus("页面已删除");
});

els.newPageForm.addEventListener("submit", async (event) => {
  if (event.submitter?.value !== "ok") {
    return;
  }
  event.preventDefault();
  const form = new FormData(els.newPageForm);
  try {
    const data = await api("/api/page", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: form.get("title"),
        file: form.get("file"),
        section: form.get("section"),
      }),
    });
    els.newPageDialog.close();
    els.newPageForm.reset();
    await loadSummary();
    await openPage(data.file);
    setStatus("新页面已创建");
  } catch (error) {
    setStatus(error.message);
  }
});

document.querySelectorAll("[data-insert]").forEach((button) => {
  button.addEventListener("click", async () => {
    const type = button.dataset.insert;
    if (type === "image") {
      await openAssets();
      return;
    }
    if (type === "alert") {
      insertText("\n> [info] 在这里写下提示内容\n");
    }
    if (type === "bilibili") {
      insertText("\n```[bilibili]\nhttps://www.bilibili.com/video/BV1xxxxxxx\n```\n");
    }
    if (type === "link") {
      insertText('\n::link[链接标题]{url="https://"}\n');
    }
    if (type === "center") {
      insertText("\n:-: 居中内容\n");
    }
  });
});

els.assetGrid.addEventListener("click", (event) => {
  const card = event.target.closest(".asset-card");
  if (!card) {
    return;
  }
  insertText(`\n![](.topwrite/assets/${card.dataset.name})\n`);
  els.assetDialog.close();
  renderPreview().catch((error) => setStatus(error.message));
});

els.assetUpload.addEventListener("change", async () => {
  const file = els.assetUpload.files[0];
  if (!file) {
    return;
  }
  const response = await fetch("/api/assets", {
    method: "POST",
    headers: { "X-Filename": encodeURIComponent(file.name) },
    body: file,
  });
  const data = await response.json();
  if (!response.ok) {
    setStatus(data.error || "上传失败");
    return;
  }
  insertText(`\n${data.markdown}\n`);
  els.assetDialog.close();
  setStatus(`已上传 ${data.name}`);
  els.assetUpload.value = "";
  renderPreview().catch((error) => setStatus(error.message));
});

window.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    savePage().catch((error) => setStatus(error.message));
  }
});

window.addEventListener("beforeunload", (event) => {
  if (state.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});

loadSummary()
  .then(() => openPage("welcome.md"))
  .catch((error) => setStatus(error.message));
