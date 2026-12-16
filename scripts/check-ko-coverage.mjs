// 読み上げ対象（韓国語・日本語・英語）が、すべて保存済みmp3になっているかを確認する（外部APIは呼ばない）
// 使い方: node scripts/check-ko-coverage.mjs            全言語（抜けがあれば終了コード1）
//         node scripts/check-ko-coverage.mjs --lang ko   韓国語だけ
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractTexts } from "./lib/app-texts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const langIdx = process.argv.indexOf("--lang");
const onlyLang = langIdx >= 0 ? process.argv[langIdx + 1] : null;
const readManifest = (rel) => {
  const f = path.join(root, rel);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
};
const manifest = { ...readManifest("audio/ko/manifest.json"), ...readManifest("audio/jaen/manifest.json") };

const names = { ko: "韓国語", ja: "日本語", en: "英語" };
let missing = 0, bad = 0, total = 0;
const examples = [];
const by = {};
for (const t of extractTexts(html)) {
  if (onlyLang && t.lang !== onlyLang) continue;
  total += 1;
  const row = (by[`${t.lang} ${t.where}`] ||= { ok: 0, ng: 0 });
  const f = manifest[t.key];
  const exists = f && fs.existsSync(path.join(root, f)) && fs.statSync(path.join(root, f)).size >= 1000;
  if (!f) { missing += 1; row.ng += 1; if (examples.length < 5) examples.push(`${t.key}（${t.where}）`); }
  else if (!exists) { bad += 1; row.ng += 1; if (examples.length < 5) examples.push(`ファイル不備: ${f}`); }
  else row.ok += 1;
}
console.log(`対象 ${total} 件`);
for (const [k, v] of Object.entries(by)) {
  const [lang, ...rest] = k.split(" ");
  console.log(`  ${names[lang]} ${rest.join(" ")}: ${v.ok}/${v.ok + v.ng}`);
}
console.log(`音声あり ${total - missing - bad} / 未生成 ${missing} / ファイル不備 ${bad}`);
if (examples.length) console.log("例:", examples.join(", "));
process.exit(missing || bad ? 1 : 0);
