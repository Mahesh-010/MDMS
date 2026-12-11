import { generateBills, overdueCheck } from "./lib/generateBills";

async function main() {
  const monthArg = process.argv[2];
  if (!monthArg) {
    console.error("Usage: npm run bills -- YYYY-MM");
    process.exit(1);
  }

  const genResult = await generateBills(monthArg);
  const overdueResult = await overdueCheck();
  console.log("Done:", { genResult, overdueResult });
}

main().catch((error) => {
  console.error("[generate-bills] Error:", error);
  process.exit(1);
});
