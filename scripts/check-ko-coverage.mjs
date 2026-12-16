// 韓国語の読み上げ対象が、すべて保存済みmp3になっているかを確認する（外部APIは呼ばない）
// 使い方: node scripts/check-ko-coverage.mjs   （抜けがあれば終了コード1）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const grab = (name) => {
  const m = html.match(new RegExp(`const ${name} = ([\\[{][\\s\\S]*?\\n  [\\]}]);`));
  if (!m) throw new Error(`${name} が index.html に見つかりません`);
  return eval(`(${m[1]})`);
};

// アプリが韓国語として読み上げうる文字列を、index.html から集める
const targets = new Map(); // 文字列 -> 出どころ
for (const [k, v] of Object.entries(grab("WORD_CARDS"))) v.forEach((w) => targets.set(w.ko, `ことばカード(${k})`));
grab("CHIIKAWA_LINES").forEach((l) => targets.set(l.ko, "ちいかわトーク"));
grab("JOSEPHINE_WORDS").forEach((w) => targets.set(w.ko, "ジョセフィーヌ先生"));
// 「もじを つくろう」: 子音10 x 母音10（index.html の initials / medials から取る）
const initials = [...html.matchAll(/\{ ch: "(.)", L: (\d+) \}/g)].map((m) => Number(m[2]));
const medials = [...html.matchAll(/\{ ch: "(.)", V: (\d+) \}/g)].map((m) => Number(m[2]));
for (const L of initials) for (const V of medials) {
  targets.set(String.fromCharCode(0xac00 + (L * 21 + V) * 28), "もじを つくろう");
}

const manifestPath = path.join(root, "audio", "ko", "manifest.json");
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};
const missing = [], noFile = [];
for (const [text, where] of targets) {
  const f = manifest[text];
  if (!f) missing.push([text, where]);
  else if (!fs.existsSync(path.join(root, f)) || fs.statSync(path.join(root, f)).size < 1000) noFile.push([text, where, f]);
}
const by = {};
for (const [, w] of targets) by[w] = (by[w] || 0) + 1;
console.log(`対象 ${targets.size} 件（子音${initials.length} x 母音${medials.length} = ${initials.length * medials.length} 音節を含む）`);
console.log(Object.entries(by).map(([k, v]) => `  ${k}: ${v}`).join("\n"));
console.log(`音声あり ${targets.size - missing.length - noFile.length} / 未生成 ${missing.length} / ファイル不備 ${noFile.length}`);
if (missing.length) console.log("未生成の例:", missing.slice(0, 5).map(([t, w]) => `${t}(${w})`).join(", "), missing.length > 5 ? "…" : "");
if (noFile.length) console.log("ファイル不備:", noFile);
process.exit(missing.length || noFile.length ? 1 : 0);
