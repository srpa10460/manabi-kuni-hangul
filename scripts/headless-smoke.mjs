import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const chromePath =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".json")) return "application/json; charset=utf-8";
  if (file.endsWith(".mp3")) return "audio/mpeg";
  return "application/octet-stream";
}

async function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = urlPath === "/" ? "/index.html" : urlPath;
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType(file) });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { server, url: `http://127.0.0.1:${port}/` };
}

async function click(page, testId) {
  const sel = `[data-testid="${testId}"]`;
  await page.waitForSelector(sel, { timeout: 8000 });
  await page.click(sel);
}

async function runQuizRound(page, activityId) {
  await page.evaluate((id) => window.__MANABI_QA__.openActivity(id), activityId);
  await page.waitForSelector('[data-screen="quiz"].active', { timeout: 8000 });
  for (let i = 0; i < 5; i += 1) {
    await page.waitForSelector('[data-testid="choice-0"]', { timeout: 8000 });
    const answered = await page.evaluate(() => window.__MANABI_QA__.answerCorrect());
    if (!answered) throw new Error(`answerCorrect failed for ${activityId} q${i + 1}`);
    await page.waitForSelector('[data-testid="quiz-next"]:not(.hidden)', { timeout: 8000 });
    await click(page, "quiz-next");
  }
  await page.waitForSelector('[data-screen="result"].active', { timeout: 8000 });
  await click(page, "result-home");
  await page.waitForSelector('[data-screen="home"].active', { timeout: 8000 });
}

async function main() {
  const errors = [];
  const { server, url } = await startServer();
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--lang=ja-JP"]
  });

  try {
    const page = await browser.newPage();
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (/favicon\.ico/i.test(text)) return;
        errors.push(`console.error: ${text}`);
      }
    });
    page.on("requestfailed", (req) => {
      const u = req.url();
      if (/favicon\.ico/i.test(u)) return;
      errors.push(`requestfailed: ${u} ${req.failure()?.errorText || ""}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        const u = res.url();
        if (/favicon\.ico/i.test(u)) return;
        errors.push(`http${res.status()}: ${u}`);
      }
    });

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(() => !!window.__MANABI_QA__);

    await page.type('[data-testid="player-name"]', "みな");
    await click(page, "save-name");

    for (const menu of ["korean", "speak", "listen", "subjects"]) {
      await click(page, `menu-${menu}`);
      await page.waitForSelector('[data-screen="menu"].active');
      await click(page, "back-home");
      await page.waitForSelector('[data-screen="home"].active');
    }

    await click(page, "menu-korean");
    for (const id of [
      "chiikawa",
      "tuna-toro",
      "hangul-origin",
      "make-letter",
      "word-cards",
      "josephine-words"
    ]) {
      await click(page, `activity-${id}`);
      await page.waitForSelector('[data-screen="activity"].active');
      if (id === "make-letter") await click(page, "speak-built");
      if (id === "josephine-words") {
        await click(page, "jose-listen-quiz");
        await page.waitForSelector('[data-screen="quiz"].active');
        for (let i = 0; i < 5; i += 1) {
          await page.waitForSelector('[data-testid="choice-0"]');
          await page.evaluate(() => window.__MANABI_QA__.answerCorrect());
          await page.waitForSelector('[data-testid="quiz-next"]:not(.hidden)');
          await click(page, "quiz-next");
        }
        await page.waitForSelector('[data-screen="result"].active');
        await click(page, "result-home");
        await click(page, "menu-korean");
        continue;
      }
      await click(page, "back-menu");
      await page.waitForSelector('[data-screen="menu"].active');
    }
    await click(page, "back-home");

    await click(page, "menu-speak");
    await click(page, "activity-pronounce");
    for (let i = 0; i < 5; i += 1) {
      await click(page, "pron-hear");
      await click(page, "pron-mic");
      await page.waitForSelector('[data-testid="pron-next"]:not(.hidden)');
      await click(page, "pron-next");
    }
    await page.waitForSelector('[data-screen="result"].active');
    await click(page, "result-home");

    await click(page, "menu-speak");
    await click(page, "activity-mimic");
    await click(page, "mimic-sample");
    await click(page, "mimic-done");
    await page.waitForSelector('[data-screen="result"].active');
    await click(page, "result-home");

    for (const id of ["listen-ko", "listen-en", "kokugo", "sansuu", "rika", "shakai", "eigo"]) {
      await runQuizRound(page, id);
    }

    // Wrong-answer softness (Josephine onee-san)
    await page.evaluate(() => window.__MANABI_QA__.openActivity("kokugo"));
    await page.waitForSelector('[data-screen="quiz"].active');
    await page.evaluate(() => window.__MANABI_QA__.answerWrong());
    await page.waitForSelector("#quiz-feedback:not(.hidden)");
    const feedback = await page.$eval("#quiz-feedback", (el) => el.textContent);
    if (!/だいじょうぶ♡/.test(feedback) || !/おしい/.test(feedback)) {
      errors.push(`soft wrong feedback missing: ${feedback}`);
    }
    await click(page, "quiz-exit");

    // Home talk soft lines present
    const homeHtml = await page.$eval("#home-talk", (el) => el.textContent);
    for (const needle of ["うれしいわ♡", "宝物なのよ♡", "みんな 主役よ"]) {
      if (!homeHtml.includes(needle)) errors.push(`home talk missing: ${needle}`);
    }

    const finalState = await page.evaluate(() => window.__MANABI_QA__.getState());
    const result = { ok: errors.length === 0, finalState, errors };
    console.log(JSON.stringify(result, null, 2));
    if (errors.length) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
