/* شرائح → صور PNG (كل شريحة ١٠٨٠×١٠٨٠). بيتشغّل في GitHub Actions. */
import fs from "node:fs";
import puppeteer from "puppeteer";

const slides = JSON.parse(process.env.SLIDES || "[]");
const title = process.env.TITLE || "فيديو";
if (!slides.length) { console.error("مفيش شرائح"); process.exit(1); }
fs.mkdirSync("dist-video", { recursive: true });

const browser = await puppeteer.launch({ headless: "new", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 1 });
for (let i = 0; i < slides.length; i++) {
  const s = slides[i];
  await page.setContent(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:1080px;height:1080px;background:#fff7ed;font-family:system-ui,"Noto Sans Arabic",Tahoma,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:80px;color:#101820}
  .k{font-size:110px;font-weight:800;color:#b45309;margin-bottom:34px;line-height:1.25}
  .d{font-size:50px;line-height:1.7;color:#3f4753;max-width:820px}
  .n{position:absolute;top:60px;right:80px;font-size:34px;color:#b45309;font-weight:700}
  .bar{position:absolute;bottom:0;left:0;right:0;height:22px;background:#b45309}
  </style></head><body><div class="n">${title}</div><div class="k">${String(s.title || "").replace(/</g, "&lt;")}</div><div class="d">${String(s.sub || "").replace(/</g, "&lt;")}</div><div class="bar"></div></body></html>`);
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: `dist-video/slide${i + 1}.png` });
}
await browser.close();
console.log("slides:", slides.length);
