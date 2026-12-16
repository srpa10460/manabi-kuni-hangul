// index.html から、読み上げ対象の文字列をすべて集める（外部APIは呼ばない）
// 戻り値: [{ id, lang, key, read, where }]
//   key  = アプリが speak() に渡す文字列（manifest のキー）
//   read = 実際に声へ送る文字列（算数の記号などは、読みに直す）
export function extractTexts(html) {
  const grab = (name) => {
    const m = html.match(new RegExp(`const ${name} = ([\\[{][\\s\\S]*?\\n  [\\]}]);`));
    if (!m) throw new Error(`${name} が index.html に見つかりません`);
    return eval(`(${m[1]})`);
  };
  const out = [];
  const seen = new Set();
  // 読み上げ用の言い直し（画面の文字は変えない）。V4が読み違えやすい漢字・記号、答えを言ってしまう問題文を直す
  const READ_FIX = {
    "あら〜 きょうも 来てくれたの？ うれしいわ♡": "あら、きょうも 来てくれたの？ うれしいわ。",
    "ハングルは、むかしの 王さま セジョンが みんなに 字を 届けたくて つくった 文字です。": "ハングルは、むかしの 王さま セジョンが、だれでも 読み書きできるように つくった 文字です。",
    "母音は 天・地・人、子音は 口の かたちを ヒントに できています。": "ぼいんは、てんと ちと ひとの すがたから。しいんは、話すときの 口や 舌の かたちから できています。",
    "だから ハングルは、「だれでも 学べる 字」として 生まれました。": "だから ハングルは、だれでも まなべる 字として 生まれました。",
    "昆虫の 足は なん本？": "こんちゅうの あしは なんぼん？",
    "影ができるのは？": "かげが できるのは？",
    "日本の しゅと は？": "にほんの しゅとは？",
    "日本の まわりは ほとんど？": "にほんの まわりは、ほとんど なに？",
    "世界には いろいろな？": "せかいには、いろいろな なにが ある？",
    "選挙で 大切なもの？": "せんきょで たいせつな ものは？",
    "音は 何で つたわる？": "おとは なにで つたわる？",
  };
  const KANJI_Q = /^「(.)」の よみは？/;
  const add = (id, lang, key, where, read = key) => {
    if (lang === "ja" && where === "ツナとトロのおはなし") read = key.replace("♡", "。").replace("あら〜 ", "あら、");
    else if (lang === "ja" && READ_FIX[key]) read = READ_FIX[key];
    else if (lang === "ja" && KANJI_Q.test(key)) read = "画面の かんじは、どう よむかな？";   // 漢字を読み上げると答えを言ってしまうため
    else if (lang === "en") read = `${key}.`;
    if (seen.has(`${lang}|${key}`)) return;
    seen.add(`${lang}|${key}`);
    out.push({ id, lang, key, read, where });
  };

  // 韓国語
  for (const [k, v] of Object.entries(grab("WORD_CARDS"))) v.forEach((w, i) => add(`word-${k}-${i}`, "ko", w.ko, `ことばカード(${k})`));
  grab("CHIIKAWA_LINES").forEach((l, i) => add(`chiikawa-${i}`, "ko", l.ko, "ちいかわトーク"));
  grab("JOSEPHINE_WORDS").forEach((w, i) => add(`jose-${i}`, "ko", w.ko, "ジョセフィーヌ先生"));
  const initials = [...html.matchAll(/\{ ch: "(.)", L: (\d+) \}/g)].map((m) => Number(m[2]));
  const medials = [...html.matchAll(/\{ ch: "(.)", V: (\d+) \}/g)].map((m) => Number(m[2]));
  for (const L of initials) for (const V of medials) {
    add(`syl-L${L}-V${V}`, "ko", String.fromCharCode(0xac00 + (L * 21 + V) * 28), "もじを つくろう");
  }

  // 日本語（おはなし）
  grab("TUNA_TORO_STORY").forEach((l, i) => add(`ja-story-${i}`, "ja", `${l.who}。${l.text}`, "ツナとトロのおはなし"));
  grab("HANGUL_ORIGIN").forEach((t, i) => add(`ja-origin-${i}`, "ja", t, "ハングルの もと"));
  // 日本語（問題文の読み上げ: 🔊 きく）
  grab("KOKUGO").forEach((q, i) => add(`ja-kokugo-${i}`, "ja", q.q, "こくご 問題文"));
  grab("RIKA").forEach((q, i) => add(`ja-rika-${i}`, "ja", q.q, "りか 問題文"));
  grab("SHAKAI").forEach((q, i) => add(`ja-shakai-${i}`, "ja", q.q, "しゃかい 問題文"));
  // 英語
  grab("EIGO").forEach((q, i) => add(`en-${i}`, "en", q.speak, "えいご"));
  // さんすう（記号を読みに直す。key は画面の問題文のまま）
  const fm = html.match(/function makeMathBank\(\) \{[\s\S]*?\n  \}\n/);
  if (!fm) throw new Error("makeMathBank が見つかりません");
  const shuffle = (a) => a;
  const makeMathBank = eval(`(${fm[0].replace("function makeMathBank", "function")})`);
  const readMath = (q) => q.replace(/×/g, "かける").replace(/÷/g, "わる").replace(/\+/g, "たす").replace(/ = \?/, " は？");
  makeMathBank().forEach((q, i) => add(`ja-math-${i}`, "ja", q.q, "さんすう 問題文", readMath(q.q)));
  return out;
}
