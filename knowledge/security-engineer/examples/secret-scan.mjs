// Worked example: refuse a commit or proposal that contains something shaped like a secret.
// Run: node knowledge/security-engineer/examples/secret-scan.mjs
const PATTERNS = [
  ["Anthropic key", /sk-ant-[A-Za-z0-9_\-]{20,}/],
  ["GitHub token", /\b(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_\-]{10,}/],
  ["Finnhub-style key assignment", /FINNHUB_API_KEY\s*[:=]\s*["']?[a-z0-9]{20}\b/i],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
export const findSecrets = (text) => PATTERNS.filter(([, r]) => r.test(text)).map(([n]) => n);

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(findSecrets('const k = Netlify.env.get("FINNHUB_API_KEY");'));          // [] - reading env is fine
  console.log(findSecrets('FINNHUB_API_KEY="abcd1234efgh5678ijkl"'));                 // flagged
  console.log(findSecrets("token: ghp_" + "a".repeat(36)));                            // flagged
}
