// 韓国語教材音声の生成（ElevenLabs 直接API、モデル eleven_v4）
// 使い方:
//   export ELEVENLABS_API_KEY=...        （値はチャットやリポジトリに書かない）
//   node scripts/generate-ko-audio.mjs               確認と見積もりだけ（生成しない）
//   node scripts/generate-ko-audio.mjs --go --limit 5   代表5件だけ生成
//   node scripts/generate-ko-audio.mjs --go             残り全部を生成
//   --no-usage-check を付けると、読み取り権限のないキー（Text to Speechのみ）でも動く（送信1000文字まで）
// 安全設計:
//   - 生成前に購読情報を取得し、見積もり文字数と残量を照合する（過去の報告値は使わない）
//   - 採用済み（ファイルあり）のフレーズは再生成しない
//   - 通信結果が不明なとき（タイムアウトなど）は自動で再送せず、その場で止まる
//   - 通常の利用時にアプリは ElevenLabs を呼ばない（保存済みmp3を再生するだけ）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const argv = process.argv.slice(2);
const argOf = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
// --set ko（既定: 韓国語）/ --set jaen（日本語・英語）
const SETS = {
  ko: { ledger: "ko-phrase-ledger.json", manifest: ["audio", "ko", "manifest.json"] },
  jaen: { ledger: "jaen-phrase-ledger.json", manifest: ["audio", "jaen", "manifest.json"] },
};
const setName = argOf("--set") || "ko";
if (!SETS[setName]) { console.error(`--set は ko か jaen です（指定: ${setName}）`); process.exit(2); }
const ledgerPath = path.join(__dirname, SETS[setName].ledger);
const manifestPath = path.join(root, ...SETS[setName].manifest);
// 声: ko は Seol。ja / en の既定は Naonao（明るく、やさしい日本語。英語も話せる）。--voice-ja / --voice-en で変更できる
const VOICES = {
  ko: "jSpOhBjpBv24H71iq4pg", // Seol - Calm & Clear Korean
  ja: argOf("--voice-ja") || "ugm72Mu4IdEPFVPLmz5z", // Naonao
  en: argOf("--voice-en") || "ugm72Mu4IdEPFVPLmz5z", // Naonao
};
const voiceOf = (row) => row.voice_id || VOICES[row.lang || "ko"];
const logPath = path.join(__dirname, "ko-audio-run.log");
const API = "https://api.elevenlabs.io";
const MODEL = "eleven_v4";
const SAFETY_FACTOR = 2; // 1文字あたり1クレジット超の可能性に備え、見積もりの2倍を残量で確保する

const args = process.argv.slice(2);
const go = args.includes("--go");
const noCheck = args.includes("--no-usage-check"); // 読み取り権限がないキー用。事前確認を省略する
const NO_CHECK_MAX_CHARS = Number(argOf("--max-chars") || 1000); // 事前確認を省略するときの送信文字数の上限（--max-chars で変更）
const only = (argOf("--only") || "").split(",").filter(Boolean); // 試し生成用: 指定したIDだけ
const limitIdx = args.indexOf("--limit");
const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;

const key = process.env.ELEVENLABS_API_KEY;
const log = (m) => {
  const line = `${new Date().toISOString()} ${m}`;
  console.log(line);
  fs.appendFileSync(logPath, line + "\n");
};
if (!key) {
  console.error("ELEVENLABS_API_KEY が未設定です。生成は行いません。");
  process.exit(2);
}
const headers = { "xi-api-key": key };

async function getJson(url) {
  const r = await fetch(API + url, { headers });
  if (!r.ok) {
    let why = "";
    try {
      const d = (await r.json()).detail;
      why = typeof d === "string" ? d : `${d?.status ?? ""} ${d?.message ?? ""}`;
    } catch (_) {}
    console.error(`ElevenLabs が ${url} を拒否しました（HTTP ${r.status}）: ${why.trim()}`);
    console.error("401 で missing_permissions の場合は、APIキーの権限（models_read / user_read / voices_read / text_to_speech）を許可してください。");
    process.exit(6);
  }
  return r.json();
}
const usage = (s) => ({
  used: s.character_count,
  limit: s.character_limit,
  remaining: s.character_limit - s.character_count,
  tier: s.tier,
  status: s.status,
  can_extend: s.can_extend_character_limit,
  allowed_extend: s.allowed_to_extend_character_limit,
});

const ledger = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
const have = (row) => fs.existsSync(path.join(root, row.file)) && row.status === "done";
const pending = ledger.filter((r) => !have(r) && (only.length === 0 || only.includes(r.phrase_id))).slice(0, limit);
const chars = pending.reduce((a, r) => a + [...r.read_text].length, 0);

let before = null;
if (noCheck) {
  if (chars > NO_CHECK_MAX_CHARS) {
    log(`事前確認を省略する場合、送信文字数は ${NO_CHECK_MAX_CHARS} 文字までです（今回 ${chars}）。--limit で件数を減らしてください。`);
    process.exit(7);
  }
  log(`--no-usage-check: 購読・モデル・声の事前確認を省略します。送信文字数 ${chars}（上限 ${NO_CHECK_MAX_CHARS}）。利用枠は ElevenLabs の画面で確認してください。`);
} else {
  before = usage(await getJson("/v1/user/subscription"));
  log(`購読: ${JSON.stringify(before)}`);
  log(`対象: 全${ledger.length}件 / 未処理${pending.length}件 / 送信文字数${chars}`);
  const models = await getJson("/v1/models");
  if (!models.some((m) => m.model_id === MODEL)) {
    log(`モデル ${MODEL} が本人のアカウントで使えません。生成を中止します。`);
    process.exit(3);
  }
  try {
    const v = await getJson(`/v1/voices/${voiceOf(pending[0] || ledger[0])}`);
    log(`声を確認: ${v.name}`);
  } catch (e) {
    log(`声 ${voiceOf(pending[0] || ledger[0])} をアカウントで確認できません（${e.message}）。ライブラリの声を「マイボイス」に追加してから再実行してください。`);
    process.exit(4);
  }
  if (before.remaining < chars * SAFETY_FACTOR) {
    log(`残量 ${before.remaining} が見積もり ${chars} x ${SAFETY_FACTOR} に足りません。生成を保留します（追加購入・超過課金は承認されていません）。`);
    process.exit(5);
  }
}
if (!go) {
  log("確認のみで終了しました。生成するには --go を付けてください（まず --go --limit 5 を推奨）。");
  process.exit(0);
}

fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
const saveLedger = () => fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1));
const saveManifest = () => {
  const m = {};
  for (const r of ledger) if (have(r)) m[r.ko_display] = r.file;
  fs.writeFileSync(manifestPath, JSON.stringify(m, null, 1));
};

let made = 0;
for (const row of pending) {
  try {
    const r = await fetch(
      `${API}/v1/text-to-speech/${voiceOf(row)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ text: row.read_text, model_id: MODEL }),
        signal: AbortSignal.timeout(60000),
      },
    );
    if (!r.ok) {
      let why = "";
      try { const d = (await r.json()).detail; why = typeof d === "string" ? d : `${d?.status ?? ""} ${d?.message ?? ""}`; } catch (_) {}
      row.status = `failed_http_${r.status}`;
      saveLedger();
      log(`${row.phrase_id}: HTTP ${r.status} ${why.trim()}。自動再送せず停止します。`);
      break;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(path.join(root, row.file), buf);
    row.status = "done";
    row.bytes = buf.length;
    made += 1;
    saveLedger();
    saveManifest();
    log(`${row.phrase_id}: 生成 ${buf.length} bytes`);
  } catch (e) {
    row.status = "unknown_check_history";
    saveLedger();
    log(`${row.phrase_id}: 通信結果が不明（${e.message}）。ElevenLabs の履歴を確認してから再実行してください。自動再送はしません。`);
    break;
  }
}

if (before) {
  const after = usage(await getJson("/v1/user/subscription"));
  log(`生成 ${made}件。利用枠: ${before.used} -> ${after.used}（差 ${after.used - before.used}）、残り ${after.remaining}`);
} else {
  log(`生成 ${made}件。利用枠の前後差は、権限がないため取得していません。ElevenLabs の画面で確認してください。`);
}
log("発音確認が必要なフレーズ: 全件。韓国語に習熟した人の確認が未了です（chiikawa-4 は 힘내자 に修正済み）。");
