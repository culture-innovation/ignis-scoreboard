// 배포용 _site 폴더 생성: 화면 파일 복사 + 환경변수(SUPABASE_URL · SUPABASE_KEY)로 config.js 작성
// GitHub Actions · Vercel 둘 다 이 스크립트를 씀
import { mkdirSync, copyFileSync, writeFileSync } from "node:fs";

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("SUPABASE_URL · SUPABASE_KEY 환경변수가 필요합니다.");
  process.exit(1);
}
mkdirSync("_site", { recursive: true });
for (const f of ["index.html", "app.js", "style.css"]) copyFileSync(f, `_site/${f}`);
writeFileSync("_site/config.js", `window.IGNIS_CONFIG = ${JSON.stringify({ url: SUPABASE_URL, key: SUPABASE_KEY })};\n`);
console.log("_site 생성 완료");
