export const TWO_HUNKS = [
  "@@ -1,3 +1,4 @@",
  " import a from \"a\";",
  "+import b from \"b\";",
  " ",
  " export {};",
  "@@ -10,2 +11,2 @@ function total() {",
  "-  return 1;",
  "+  return 2;",
  " }",
].join("\n");

export const NO_NEWLINE = [
  "@@ -1 +1 @@",
  "-old",
  "\\ No newline at end of file",
  "+new",
  "\\ No newline at end of file",
].join("\n");

export const NEW_FILE = ["@@ -0,0 +1,2 @@", "+one", "+two"].join("\n");

export const DELETED_FILE = ["@@ -1,2 +0,0 @@", "-one", "-two"].join("\n");

export const CRLF = "@@ -1,2 +1,2 @@\r\n context\r\n-old\r\n+new\r";

export const HEADER_LOOKALIKES = [
  "@@ -1,2 +1,2 @@",
  "--- a comment marker",
  "+++counter;",
].join("\n");

export const REPEATED_HUNKS = [
  "@@ -1 +1 @@",
  "-old",
  "+new",
  "@@ -10 +10 @@",
  "-other",
  "+changed",
  "@@ -20 +20 @@",
  "-old",
  "+new",
].join("\n");
