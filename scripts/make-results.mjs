// Regenerates RESULTS.md from real command output. Never edit RESULTS.md by hand.
// Usage: npm run results   (first run: npx playwright install chromium)
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const STEPS = [
  ["Typecheck", "npm run -s typecheck"],
  ["Gate and attack tests", "npm test -- --reporter=verbose"],
  ["Demo: one agent session, end to end", "npm run -s demo"],
  ["Approval inbox: Playwright against a production build", "npm run -s inbox:e2e"],
];

// Colour codes and this machine's path carry no result; everything else is verbatim.
const clean = (s) => s.replace(/\u001b\[[0-9;]*m/g, "").replaceAll(process.cwd(), ".").trim();

// Playwright sets FORCE_COLOR itself, and Node warns when NO_COLOR is also set, so set neither.
const env = { ...process.env };
delete env.NO_COLOR;
delete env.FORCE_COLOR;

let failed = 0;
const sections = STEPS.map(([title, command]) => {
  const r = spawnSync(command, { shell: true, encoding: "utf8", env });
  if (r.status !== 0) failed++;
  const output = clean(`${r.stdout}\n${r.stderr}`) || "(no output)";
  return `## ${title}\n\n\`${command}\`: exit ${r.status}, ${r.status === 0 ? "OK" : "FAILED"}\n\n\`\`\`\n${output}\n\`\`\`\n`;
});

const date = new Date().toISOString().slice(0, 10);
writeFileSync(
  "RESULTS.md",
  `# Results\n\nGenerated ${date} by \`scripts/make-results.mjs\`. Every block below is captured command output.\n\n${sections.join("\n")}`,
);
console.log(`wrote RESULTS.md (${STEPS.length} sections, ${failed} failed)`);
process.exit(failed ? 1 : 0);
