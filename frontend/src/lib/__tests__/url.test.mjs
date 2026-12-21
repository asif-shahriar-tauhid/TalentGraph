import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { normalizeHttpUrl } from "../url.ts";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function walkSourceFiles(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(fullPath, files);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("normalizeHttpUrl", () => {
  it("returns empty string for empty or whitespace input", () => {
    assert.equal(normalizeHttpUrl(""), "");
    assert.equal(normalizeHttpUrl("   "), "");
  });

  it("prepends https:// when no URI scheme is present", () => {
    assert.equal(normalizeHttpUrl("www.nullscode.com"), "https://www.nullscode.com");
    assert.equal(normalizeHttpUrl("  nullscode.com/about  "), "https://nullscode.com/about");
  });

  it("preserves existing http/https and non-http schemes untouched", () => {
    assert.equal(normalizeHttpUrl("http://localhost:3000"), "http://localhost:3000");
    assert.equal(normalizeHttpUrl("https://example.com"), "https://example.com");
    assert.equal(normalizeHttpUrl("javascript:alert(1)"), "javascript:alert(1)");
    assert.equal(normalizeHttpUrl("ftp://example.com"), "ftp://example.com");
  });
});

describe("React currentTarget regression check", () => {
  it("does not read e.currentTarget inside functional state updaters", () => {
    const offenders = [];
    for (const file of walkSourceFiles(srcDir)) {
      const lines = fs.readFileSync(file, "utf8").split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (/currentTarget\.(value|checked|files)/.test(lines[i])) {
          const context = lines.slice(Math.max(0, i - 4), i + 1).join("\n");
          if (/\(\s*(prev|curr|current|state|draft|old)\s*\)\s*=>/.test(context)) {
            offenders.push(`${path.relative(srcDir, file)}:${i + 1}`);
          }
        }
      }
    }
    assert.deepEqual(offenders, []);
  });
});
