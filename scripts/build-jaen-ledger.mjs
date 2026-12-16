// 日本語・英語の読み上げ台帳（scripts/jaen-phrase-ledger.json）を、index.html から作る
// 既にある行の status や bytes は、そのまま残す（再実行しても、生成済みを pending に戻さない）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractTexts } from "./lib/app-texts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ledgerPath = path.join(root, "scripts", "jaen-phrase-ledger.json");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const old = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath, "utf8")) : [];
const oldById = new Map(old.map((r) => [r.phrase_id, r]));
const rows = extractTexts(html)
  .filter((t) => t.lang !== "ko")
  .map((t) => {
    const prev = oldById.get(t.id);
    return {
      phrase_id: t.id, source: t.where, lang: t.lang,
      ko_display: t.key,            // manifest のキー（アプリが speak() に渡す文字列）。ko 台帳と項目名をそろえている
      read_text: t.read, chars: [...t.read].length,
      model: "eleven_v4", file: `audio/jaen/${t.id}.mp3`,
      status: prev?.status ?? "pending", bytes: prev?.bytes,
      native_check: prev?.native_check ?? "未確認",
    };
  });
fs.writeFileSync(ledgerPath, JSON.stringify(rows, null, 1));
const by = {};
for (const r of rows) by[r.lang] = (by[r.lang] || 0) + 1;
console.log(`台帳 ${rows.length} 件`, by, `送信文字数の合計 ${rows.reduce((a, r) => a + r.chars, 0)}`);
