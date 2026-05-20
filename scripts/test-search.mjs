import { createWebSearchRunner } from "../src/search/web-search-runner.ts";

const run = createWebSearchRunner(5);
const results = await run("intermittent fasting");
console.log("count", results.length);
for (const r of results.slice(0, 4)) {
  console.log("-", r.title, r.url.slice(0, 60));
}
