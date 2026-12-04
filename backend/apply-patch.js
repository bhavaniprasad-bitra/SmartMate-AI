"use strict";

// Run once, inside the backend folder:   node apply-patch.js
// It makes a backup of server.js and then connects image-routes.js.

const fs = require("fs");
const path = require("path");

const serverFile = path.join(__dirname, "server.js");
const backupFile = path.join(__dirname, "server.backup-before-graphs.js");

if (!fs.existsSync(serverFile)) {
    console.error("server.js not found. Run this file inside the backend folder.");
    process.exit(1);
}

if (!fs.existsSync(path.join(__dirname, "image-routes.js"))) {
    console.error("image-routes.js not found. Copy it into this folder first.");
    process.exit(1);
}

let code = fs.readFileSync(serverFile, "utf8");

if (code.includes("image-routes")) {
    console.log("Already patched. Nothing to do.");
    process.exit(0);
}

const original = code;

// 1. Rename the original prompt and add the graph instructions after it
const promptStart = "const SMARTMATE_SYSTEM_PROMPT = `";

if (!code.includes(promptStart)) {
    console.error("Could not find SMARTMATE_SYSTEM_PROMPT in server.js. Nothing changed.");
    process.exit(1);
}

code = code.replace(
    promptStart,
    "const SMARTMATE_BASE_PROMPT = `"
);

const promptEnd =
    /(Think carefully, understand the document, and answer\s+the user's actual request\.\s*`;)/;

if (!promptEnd.test(code)) {
    console.error("Could not find the end of the system prompt. Nothing changed.");
    process.exit(1);
}

code = code.replace(
    promptEnd,
    "$1\n\n// Graph / chart / diagram instructions (image-routes.js)\n" +
    "const SMARTMATE_SYSTEM_PROMPT =\n" +
    "    SMARTMATE_BASE_PROMPT + require(\"./image-routes\").GRAPH_PROMPT;"
);

// 2. Register the image routes before the frontend section
const anchor = 'app.get("/math-render.js"';

if (!code.includes(anchor)) {
    console.error("Could not find the frontend section. Nothing changed.");
    process.exit(1);
}

code = code.replace(
    anchor,
    "// Image generation routes (image-routes.js)\n" +
    "require(\"./image-routes\").register(app, {\n" +
    "    requireAuth,\n" +
    "    dataFolder,\n" +
    "    geminiKey: GEMINI_API_KEY,\n" +
    "    geminiTextModel: GEMINI_MODEL,\n" +
    "    ollamaUrl: OLLAMA_URL,\n" +
    "    ollamaModel: OLLAMA_MODEL\n" +
    "});\n\n" +
    anchor
);

fs.writeFileSync(backupFile, original, "utf8");
fs.writeFileSync(serverFile, code, "utf8");

console.log("Done. Backup saved as server.backup-before-graphs.js");
console.log("Now restart the server.");
