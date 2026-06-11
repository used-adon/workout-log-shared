const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const PORT = process.env.PORT || 4173;
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "workout-log.json");
const DEFAULT_BODY_PARTS = [
  { id: "chest", label: "胸", color: "#d94d4d", exercises: ["ベンチプレス", "マシンペックフライ"], targetPerWeek: 2 },
  { id: "shoulder", label: "肩", color: "#2f75c9", exercises: ["インクラインサイドレイズ", "リアレイズ"], targetPerWeek: 2 },
  { id: "back", label: "背", color: "#cf9f2e", exercises: ["チンニング", "マシンロー"], targetPerWeek: 2 },
];
const DEFAULT_DATA = { account: "魁人", records: {}, bodyParts: DEFAULT_BODY_PARTS, updatedAt: null };

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname === "/api/data") {
      await handleDataApi(request, response);
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "Method not allowed" });
      return;
    }

    await serveStatic(url.pathname, response, request.method === "HEAD");
  } catch (error) {
    sendJson(response, 500, { error: "Server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Workout Log running on http://localhost:${PORT}`);
});

async function handleDataApi(request, response) {
  if (request.method === "GET") {
    sendJson(response, 200, await readWorkoutData());
    return;
  }

  if (request.method === "PUT") {
    const body = await readRequestBody(request);
    const parsed = JSON.parse(body || "{}");
    const safeData = normalizeWorkoutData(parsed);
    safeData.updatedAt = new Date().toISOString();
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(safeData, null, 2), "utf8");
    sendJson(response, 200, safeData);
    return;
  }

  sendJson(response, 405, { error: "Method not allowed" });
}

async function readWorkoutData() {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return normalizeWorkoutData(JSON.parse(raw));
  } catch {
    return DEFAULT_DATA;
  }
}

function normalizeWorkoutData(data) {
  return {
    account: "魁人",
    records: data && typeof data.records === "object" && !Array.isArray(data.records) ? data.records : {},
    bodyParts: Array.isArray(data?.bodyParts) ? data.bodyParts : DEFAULT_BODY_PARTS,
    updatedAt: typeof data?.updatedAt === "string" ? data.updatedAt : null,
  };
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        request.destroy();
        reject(new Error("Payload too large"));
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

async function serveStatic(urlPath, response, headOnly) {
  const requestPath = decodeURIComponent(urlPath === "/" ? "/index.html" : urlPath);
  const filePath = path.normalize(path.join(ROOT, requestPath));

  if (!filePath.startsWith(ROOT) || filePath.includes(`${path.sep}data${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  const content = await fs.readFile(filePath);
  response.writeHead(200, {
    "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
  });
  if (!headOnly) response.end(content);
  else response.end();
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(data));
}
