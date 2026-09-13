import fs from "node:fs";
import path from "node:path";

const specsDir = path.resolve(process.cwd(), "specs");

if (!fs.existsSync(specsDir)) {
  console.log("No specs/ directory found; nothing to validate.");
  process.exit(0);
}

const failures = [];
const entries = fs.readdirSync(specsDir, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith("_"));

for (const entry of entries) {
  const slug = entry.name;
  const dir = path.join(specsDir, slug);

  const specPath = path.join(dir, "spec.md");
  if (!fs.existsSync(specPath)) {
    failures.push(`${slug}: missing spec.md`);
    continue;
  }

  const spec = fs.readFileSync(specPath, "utf8");
  if (!/^##\s+Requirements/m.test(spec)) failures.push(`${slug}: spec.md missing '## Requirements'`);
  if (!/^##\s+Acceptance Criteria/m.test(spec)) failures.push(`${slug}: spec.md missing '## Acceptance Criteria'`);

  const reqIds = new Set([...spec.matchAll(/\bR(\d+)\b/g)].map(m => `R${m[1]}`));
  const acIds = new Set([...spec.matchAll(/\bAC(\d+)\b/g)].map(m => `AC${m[1]}`));
  if (reqIds.size === 0) failures.push(`${slug}: no requirement ids (R#)`);
  if (acIds.size === 0) failures.push(`${slug}: no acceptance criteria ids (AC#)`);

  const designPath = path.join(dir, "design.md");
  if (!fs.existsSync(designPath)) failures.push(`${slug}: missing design.md`);

  const tasksPath = path.join(dir, "tasks.md");
  if (!fs.existsSync(tasksPath)) {
    failures.push(`${slug}: missing tasks.md`);
  } else {
    const tasks = fs.readFileSync(tasksPath, "utf8");
    if (!/\bR\d+\b/.test(tasks)) failures.push(`${slug}: tasks.md references no requirement id (R#)`);
    if (!/\b(T\d+|AC\d+)\b/.test(tasks)) failures.push(`${slug}: tasks.md has no task (T#) or acceptance criteria (AC#) references`);
  }
}

if (failures.length > 0) {
  console.error("Spec validation failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`Spec validation passed (${entries.length} spec(s)).`);
