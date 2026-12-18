// Lists GitHub suggestions Rob has approved as bugs (label "bug-approved") that aren't on the bug tracker yet
// (ARCHITECTURE.md, Bug tracker). Claude writes the entry in content/bugs.json from each one and shows Rob first.
// Needs the GitHub CLI, signed in. Usage: node tools/bug-issues.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const REPO = "BonSAI0t/bonzy-almanac";
const LABEL = "bug-approved";

const listed = new Set(JSON.parse(readFileSync("content/bugs.json", "utf8")).bugs.map((b) => b.issue).filter(Boolean));
const issues = JSON.parse(
  execFileSync("gh", ["issue", "list", "--repo", REPO, "--label", LABEL, "--state", "all", "--limit", "200", "--json", "number,title,url,body,createdAt"], { encoding: "utf8" }),
);
const fresh = issues.filter((i) => !listed.has(i.number)).sort((a, b) => a.number - b.number);
for (const i of fresh) console.log(`#${i.number} ${i.title}\n${i.url}\n${i.body.trim()}\n${"-".repeat(60)}`);
console.log(`${fresh.length} approved suggestion(s) not on the bug tracker yet (${issues.length} labeled "${LABEL}")`);
