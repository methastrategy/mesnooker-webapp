// scripts/pre-e2e.ts — Pre-flight cleanup for E2E tests
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export function runPreE2E() {
  if (process.env.TEST_WORKER_INDEX || process.env.PRE_E2E_RAN === "1") {
    return;
  }
  process.env.PRE_E2E_RAN = "1";

  // Ensure Next.js production build exists. Playwright reports an occupied port.
  const buildIdPath = path.join(process.cwd(), ".next", "BUILD_ID");
  if (!fs.existsSync(buildIdPath)) {
    console.log("[pre-e2e] No Next.js production build found. Running 'npm run build'...");
    execSync("npm run build", { stdio: "inherit" });
  }
}

// Auto-run when executed directly via CLI
if (process.argv[1] && path.basename(process.argv[1]).startsWith("pre-e2e")) {
  runPreE2E();
}
