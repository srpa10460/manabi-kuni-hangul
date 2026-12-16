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
  const add = (id, lang, key, where, read = key) => {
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
