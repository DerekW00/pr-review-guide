export const RETRY_RULE = {
  id: "retry",
  area: "retries",
  label: "Likely",
  reason: "Retry behavior changed",
  addedLine: "\\bretry\\b",
};

export const SQL_RULE = {
  id: "sql",
  area: "stored-data",
  label: "Confirmed",
  reason: "SQL file changed",
  paths: ["**/*.sql"],
};

export const RETRY_LINES = [
  "@@ -10,0 +10,3 @@",
  "+// retry later",
  '+const name = "retry";',
  "+await retry(fn)",
].join("\n");
