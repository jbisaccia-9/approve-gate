// Scans every file git would publish (tracked + staged + untracked-but-not-ignored)
// for two things: the author's private patterns in the gitignored `.leak-patterns`
// file (one regex per line, `#` comments allowed), and common secret shapes.
// Exits 1 on any hit, so it can gate a commit or a push.
//
// Usage: npm run leakscan
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const PATTERN_FILE = ".leak-patterns";

if (!existsSync(PATTERN_FILE)) {
  console.error(`leakscan: ${PATTERN_FILE} is missing. Create it locally (it is gitignored) with one regex per line.`);
  process.exit(2);
}

const privatePatterns = readFileSync(PATTERN_FILE, "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => new RegExp(l, "i"));

// Secret shapes are case-sensitive on purpose: "AKIA" means something, "akia" does not.
const secretPatterns = [
  /gh[opsu]_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /sk-(ant-)?[A-Za-z0-9_-]{20,}/,
  /\b(AKIA|ASIA)[A-Z0-9]{16}\b/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/,
  /AIza[0-9A-Za-z_-]{35}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/,
];

// `-co --exclude-standard` = cached (tracked) + others (untracked), minus anything .gitignore hides.
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && f !== PATTERN_FILE && existsSync(f));

let hits = 0;
for (const file of files) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const re of privatePatterns) {
      // Print the location only, never the matching text or the pattern: both are private.
      if (re.test(line)) { console.error(`leakscan: private pattern hit at ${file}:${i + 1}`); hits++; }
    }
    for (const re of secretPatterns) {
      if (re.test(line)) { console.error(`leakscan: secret-shaped string at ${file}:${i + 1}`); hits++; }
    }
  });
}

if (hits > 0) {
  console.error(`leakscan: ${hits} hit(s) in ${files.length} files`);
  process.exit(1);
}
console.log(`leakscan: clean (${files.length} files, ${privatePatterns.length} private patterns)`);
