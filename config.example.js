// 이 파일을 config.js로 복사해 값을 채움(config.js는 Git에 올리지 않음)
// 배포 때는 GitHub Actions가 저장소 Secrets(SUPABASE_URL · SUPABASE_KEY)로 config.js를 만듦
window.IGNIS_CONFIG = {
  url: "https://YOUR_PROJECT.supabase.co",
  key: "API_KEY_SAMPLE",
};
