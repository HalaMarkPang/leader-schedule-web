/**
 * Clone official template and fill cells.
 * Font rules (must match source.docx):
 * - Title: 方正小标宋_GBK
 * - Leader name: 方正黑体_GBK
 * - Schedule body: 方正仿宋_GBK
 * Size 21 (10.5pt), bold, line=300 exact.
 */

const JSZip = require("./jszip.min.js");
const { DOMParser, XMLSerializer } = require("./xmldom/index.js");
const TEMPLATE_BASE64 = require("./templateBase64.js");

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const NOTE_TEXT = "（排序待区委组织部反馈）";

const FONTS = {
  title: "方正小标宋_GBK",
  name: "方正黑体_GBK",
  body: "方正仿宋_GBK"
};

function localName(node) {
  if (!node || !node.nodeName) return "";
  const n = node.nodeName;
  const i = n.indexOf(":");
  return i >= 0 ? n.slice(i + 1) : n;
}

function childrenByLocal(parent, name) {
  const out = [];
  if (!parent || !parent.childNodes) return out;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const c = parent.childNodes[i];
    if (c.nodeType === 1 && localName(c) === name) out.push(c);
  }
  return out;
}

function descendantsByLocal(root, name) {
  const out = [];
  function walk(n) {
    if (!n) return;
    if (n.nodeType === 1 && localName(n) === name) out.push(n);
    if (n.childNodes) {
      for (let i = 0; i < n.childNodes.length; i++) walk(n.childNodes[i]);
    }
  }
  walk(root);
  return out;
}

function textOf(el) {
  return descendantsByLocal(el, "t")
    .map((t) => t.textContent || "")
    .join("");
}

function firstRpr(el) {
  const runs = descendantsByLocal(el, "r");
  for (const r of runs) {
    const rpr = childrenByLocal(r, "rPr")[0];
    if (rpr) return rpr.cloneNode(true);
  }
  const pPrs = descendantsByLocal(el, "pPr");
  for (const pPr of pPrs) {
    const rpr = childrenByLocal(pPr, "rPr")[0];
    if (rpr) return rpr.cloneNode(true);
  }
  return null;
}

function eastAsiaOf(rpr) {
  if (!rpr) return "";
  const fonts = childrenByLocal(rpr, "rFonts")[0];
  if (!fonts) return "";
  return (
    fonts.getAttribute("w:eastAsia") ||
    fonts.getAttribute("eastAsia") ||
    ""
  );
}

/** Ensure rPr carries the required eastAsia font (and bold/size defaults). */
function ensureRpr(doc, rpr, fontName) {
  let node = rpr ? rpr.cloneNode(true) : doc.createElementNS(W_NS, "w:rPr");

  let fonts = childrenByLocal(node, "rFonts")[0];
  if (!fonts) {
    fonts = doc.createElementNS(W_NS, "w:rFonts");
    if (node.firstChild) node.insertBefore(fonts, node.firstChild);
    else node.appendChild(fonts);
  }
  fonts.setAttribute("w:eastAsia", fontName);
  fonts.setAttribute("w:cs", fontName);
  fonts.setAttribute("w:hint", "eastAsia");

  if (!childrenByLocal(node, "b")[0]) {
    node.appendChild(doc.createElementNS(W_NS, "w:b"));
  }
  if (!childrenByLocal(node, "bCs")[0]) {
    node.appendChild(doc.createElementNS(W_NS, "w:bCs"));
  }

  let sz = childrenByLocal(node, "sz")[0];
  if (!sz) {
    sz = doc.createElementNS(W_NS, "w:sz");
    node.appendChild(sz);
  }
  sz.setAttribute("w:val", "21");

  let szCs = childrenByLocal(node, "szCs")[0];
  if (!szCs) {
    szCs = doc.createElementNS(W_NS, "w:szCs");
    node.appendChild(szCs);
  }
  szCs.setAttribute("w:val", "21");

  return node;
}

function makeRun(doc, text, rpr) {
  const r = doc.createElementNS(W_NS, "w:r");
  if (rpr) r.appendChild(rpr.cloneNode(true));
  const t = doc.createElementNS(W_NS, "w:t");
  if (/^\s|\s$|  /.test(text)) {
    t.setAttribute("xml:space", "preserve");
  }
  t.appendChild(doc.createTextNode(text));
  r.appendChild(t);
  return r;
}

function clearRuns(paragraph) {
  const toRemove = [];
  for (let i = 0; i < paragraph.childNodes.length; i++) {
    const c = paragraph.childNodes[i];
    if (c.nodeType !== 1) continue;
    const ln = localName(c);
    if (ln === "r" || ln === "hyperlink" || ln === "ins" || ln === "del") {
      toRemove.push(c);
    }
  }
  toRemove.forEach((n) => paragraph.removeChild(n));
}

function setParagraphText(paragraph, text, rpr, doc) {
  clearRuns(paragraph);
  paragraph.appendChild(makeRun(doc, text, rpr));
}

function splitItems(content) {
  content = String(content || "").trim();
  if (!content) return [];
  content = content.replace(/．/g, ".");
  const lines = content
    .split(/\n/)
    .map((ln) => ln.trim())
    .filter(Boolean);
  if (lines.length > 1) {
    return lines.map((ln) => ln.replace(/^\d+[\.、．]\s*/, ""));
  }
  const parts = content.split(/(?:(?<=\D)|^)(\d+)[\.、．]\s*/);
  if (parts.length >= 3) {
    const items = [];
    for (let i = 1; i + 1 < parts.length; i += 2) {
      const item = (parts[i + 1] || "").trim();
      if (item) items.push(item);
    }
    if (items.length) return items;
  }
  return [content];
}

function periodLines(period, content) {
  const items = splitItems(content);
  if (!items.length) return [`${period}：`];
  if (items.length === 1) return [`${period}：${items[0]}`];
  const lines = [`${period}：1.${items[0]}`];
  for (let i = 1; i < items.length; i++) {
    lines.push(`${i + 1}.${items[i]}`);
  }
  return lines;
}

function formatLeaderName(name) {
  name = String(name || "").replace(/\s+/g, "");
  if (name.length === 2) return `${name[0]}  ${name[1]}`;
  return name;
}

function setCellLines(cell, lines, doc, fontName) {
  const paragraphs = childrenByLocal(cell, "p");
  const templateP = paragraphs[0] || doc.createElementNS(W_NS, "w:p");
  const pPr = childrenByLocal(templateP, "pPr")[0];
  const rpr = ensureRpr(doc, firstRpr(cell) || firstRpr(templateP), fontName);

  paragraphs.forEach((p) => cell.removeChild(p));

  lines.forEach((line) => {
    const p = doc.createElementNS(W_NS, "w:p");
    if (pPr) p.appendChild(pPr.cloneNode(true));
    // Keep paragraph mark rPr font consistent too
    const pPrNow = childrenByLocal(p, "pPr")[0];
    if (pPrNow) {
      const old = childrenByLocal(pPrNow, "rPr")[0];
      if (old) pPrNow.removeChild(old);
      pPrNow.appendChild(ensureRpr(doc, rpr, fontName));
    }
    setParagraphText(p, line, rpr, doc);
    cell.appendChild(p);
  });
}

function setNameCell(cell, name, doc) {
  const paragraphs = childrenByLocal(cell, "p");
  if (!paragraphs.length) return;
  const rpr = ensureRpr(doc, firstRpr(cell), FONTS.name);
  for (let i = 1; i < paragraphs.length; i++) {
    cell.removeChild(paragraphs[i]);
  }
  const p = paragraphs[0];
  const pPr = childrenByLocal(p, "pPr")[0];
  if (pPr) {
    const old = childrenByLocal(pPr, "rPr")[0];
    if (old) pPr.removeChild(old);
    pPr.appendChild(ensureRpr(doc, rpr, FONTS.name));
  }
  setParagraphText(p, formatLeaderName(name), rpr, doc);
}

function updateTitle(body, scheduleDate, doc) {
  const paras = childrenByLocal(body, "p");
  for (const p of paras) {
    const text = textOf(p);
    if (text.includes("工作安排") && text.includes("经开区")) {
      const rpr = ensureRpr(doc, firstRpr(p), FONTS.title);
      const title = `经开区管委会（区政府）领导${scheduleDate.getMonth() + 1}月${scheduleDate.getDate()}日工作安排`;
      const pPr = childrenByLocal(p, "pPr")[0];
      if (pPr) {
        const old = childrenByLocal(pPr, "rPr")[0];
        if (old) pPr.removeChild(old);
        pPr.appendChild(ensureRpr(doc, rpr, FONTS.title));
      }
      setParagraphText(p, title, rpr, doc);
      return;
    }
  }
}

function removeNote(body) {
  const paras = childrenByLocal(body, "p");
  paras.forEach((p) => {
    if (textOf(p).includes(NOTE_TEXT)) body.removeChild(p);
  });
}

function leaderBlocks(table) {
  const rows = childrenByLocal(table, "tr");
  const blocks = [];
  for (let i = 1; i + 1 < rows.length; i += 2) {
    blocks.push([rows[i], rows[i + 1]]);
  }
  return blocks;
}

function parseDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
  if (!m) throw new Error("date must be YYYY-MM-DD");
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function assertFormat(xml) {
  const checks = [
    [FONTS.title, "标题字体"],
    [FONTS.name, "姓名字体"],
    [FONTS.body, "正文字体"]
  ];
  for (const [font, label] of checks) {
    if (!xml.includes(`w:eastAsia="${font}"`)) {
      throw new Error(`版式校验失败：缺少${label} ${font}`);
    }
  }
  if (xml.includes(NOTE_TEXT)) {
    throw new Error("版式校验失败：备注段落未删除");
  }
  if (!xml.includes("w:vMerge")) {
    throw new Error("版式校验失败：姓名纵向合并丢失");
  }
  if (!xml.includes('w:lineRule="exact"')) {
    throw new Error("版式校验失败：行距设置丢失");
  }
}

async function fillDocument(leaders, dateStr, templatePath) {
  if (!Array.isArray(leaders) || leaders.length !== 10) {
    throw new Error("需要恰好 10 位领导（与模板行数一致）");
  }
  const scheduleDate = parseDate(dateStr);
  const tpl = templatePath
    ? templatePath
    : base64ToUint8Array(TEMPLATE_BASE64);
  const zip = await JSZip.loadAsync(tpl);
  const xml = await zip.file("word/document.xml").async("string");
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const body = descendantsByLocal(doc, "body")[0];
  if (!body) throw new Error("invalid document.xml: missing body");

  updateTitle(body, scheduleDate, doc);
  removeNote(body);

  const table = childrenByLocal(body, "tbl")[0];
  if (!table) throw new Error("template missing main table");
  const blocks = leaderBlocks(table);
  if (blocks.length !== 10) {
    throw new Error(`template leader blocks expected 10, got ${blocks.length}`);
  }

  leaders.forEach((leader, idx) => {
    const [amRow, pmRow] = blocks[idx];
    const amCells = childrenByLocal(amRow, "tc");
    const pmCells = childrenByLocal(pmRow, "tc");
    if (amCells.length < 3 || pmCells.length < 3) {
      throw new Error("unexpected table shape");
    }
    setNameCell(amCells[0], leader.name, doc);
    setCellLines(amCells[1], periodLines("上午", leader.today_am), doc, FONTS.body);
    setCellLines(amCells[2], periodLines("上午", leader.yesterday_am), doc, FONTS.body);
    setCellLines(pmCells[1], periodLines("下午", leader.today_pm), doc, FONTS.body);
    setCellLines(pmCells[2], periodLines("下午", leader.yesterday_pm), doc, FONTS.body);
  });

  const outXml = new XMLSerializer().serializeToString(doc);
  assertFormat(outXml);
  zip.file("word/document.xml", outXml);
  const buf = await zip.generateAsync({
    type: "arraybuffer",
    compression: "DEFLATE"
  });
  return {
    buffer: buf,
    filename: `经开区管委会（区政府）领导${scheduleDate.getMonth() + 1}月${scheduleDate.getDate()}日工作安排.docx`
  };
}

module.exports = {
  fillDocument,
  NOTE_TEXT,
  FONTS
};
