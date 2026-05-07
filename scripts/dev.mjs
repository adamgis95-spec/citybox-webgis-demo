import { spawn } from "node:child_process";

const viteBin = "node_modules/vite/bin/vite.js";
const processes = [];

if (await isApiProxyRunning()) {
  console.log("[citybox-dev] API proxy already running on http://127.0.0.1:8787");
} else {
  processes.push(spawn(process.execPath, ["server/index.mjs"], { stdio: "inherit", env: process.env }));
}

processes.push(
  spawn(process.execPath, [viteBin, "--host", "0.0.0.0"], {
    stdio: "inherit",
    env: process.env,
  }),
);

function shutdown(signal) {
  for (const child of processes) {
    if (!child.killed) child.kill(signal);
  }
}

process.on("SIGINT", () => {
  shutdown("SIGINT");
  process.exit(0);
});

process.on("SIGTERM", () => {
  shutdown("SIGTERM");
  process.exit(0);
});

for (const child of processes) {
  child.on("error", (error) => {
    console.error(`[citybox-dev] failed to start process: ${error.message}`);
    shutdown("SIGTERM");
    process.exit(1);
  });

  child.on("exit", (code) => {
    if (code && code !== 0) {
      shutdown("SIGTERM");
      process.exit(code);
    }
  });
}

async function isApiProxyRunning() {
  try {
    const response = await fetch("http://127.0.0.1:8787/api/health", { signal: AbortSignal.timeout(800) });
    return response.ok;
  } catch {
    return false;
  }
}
