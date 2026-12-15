import { createReadStream, readFileSync } from "node:fs";
import { access, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createMockRestconfServer } from "../examples/next-static/mock-restconf.mjs";

const root = fileURLToPath(
  new URL("../examples/next-static/out/", import.meta.url),
);
// The page must talk to the origin written in the shipped runtime config — derive
// the mock and every assertion from that file, not from a hardcoded address.
const runtimeConfig = JSON.parse(
  readFileSync(
    new URL("../examples/next-static/public/yang-config.json", import.meta.url),
    "utf8",
  ),
);
const configOrigin = new URL(runtimeConfig.restconfOrigin);
const configBase = `${runtimeConfig.restconfOrigin}${runtimeConfig.restconfRoot}`;
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const mock = createMockRestconfServer();
let staticServer;
let browser;
// Route selector (10.4.10.7): "all" (default), "app" or "pages" — the React 18
// leg exercises the Pages Router alone, the only route that consumes the installed react.
const requestedRoute = (process.argv[2] ?? "all").toLowerCase();
if (!["all", "app", "pages"].includes(requestedRoute)) {
  throw new Error(
    `Unknown route selector '${requestedRoute}' — expected all, app or pages`,
  );
}
// The installed major the Pages Router must report (10.4.10.6).
const installedReactMajor = Number(
  JSON.parse(
    readFileSync(
      new URL("../node_modules/react/package.json", import.meta.url),
      "utf8",
    ),
  ).version.split(".")[0],
);

async function temperature(configBase) {
  const body = await (
    await fetch(`${configBase}/data/oven:oven`, {
      headers: { Accept: "application/yang-data+json" },
    })
  ).json();
  return body["oven:oven"]?.temperature;
}

async function exerciseConsole(browser, url, label, configBase, route) {
  const page = await browser.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("requestfailed", (request) =>
    consoleErrors.push(
      `${request.url()}: ${request.failure()?.errorText ?? "request failed"}`,
    ),
  );
  try {
    await page.goto(url);
    await page.getByRole("button", { name: "Connect and load schema" }).click();
    await page.waitForFunction(
      () => {
        const status =
          document.querySelector('[role="status"]')?.textContent ?? "";
        return status.includes("Connected") || status.includes("failed");
      },
      undefined,
      { timeout: 10000 },
    );
    // 10.4.10.6 — prove which React this route executes, from the page itself.
    const reactVersion = await page
      .locator("[data-react-version]")
      .getAttribute("data-react-version");
    if (!reactVersion || !/^\d+\.\d+\.\d+/.test(reactVersion))
      throw new Error(`${label} did not report a React version`);
    if (
      route === "pages" &&
      Number(reactVersion.split(".")[0]) !== installedReactMajor
    ) {
      throw new Error(
        `Pages Router ran React ${reactVersion} — expected the installed major ${installedReactMajor}`,
      );
    }
    console.log(`${label} ran React ${reactVersion}.`);
    const connectionStatus = await page.getByRole("status").textContent();
    if (!connectionStatus?.includes("Connected")) {
      throw new Error(
        `Connection failed: ${connectionStatus}; ${await page.locator('[role="alert"]').allTextContents()}; browser errors: ${[...pageErrors, ...consoleErrors].join("; ")}`,
      );
    }
    await page
      .getByRole("heading", { name: "Configuration" })
      .waitFor({ timeout: 5000 });

    const temperatureField = page.locator(".fields").getByRole("spinbutton");
    const beforeInvalid = await temperature(configBase);
    await temperatureField.fill("300");
    await page
      .getByRole("button", { name: "Validate and save with PATCH" })
      .click();
    await page.getByRole("alert").filter({ hasText: "range" }).waitFor();
    if ((await temperature(configBase)) !== beforeInvalid)
      throw new Error("Invalid local value was sent to RESTCONF");

    await temperatureField.fill("215");
    await page
      .getByRole("button", { name: "Validate and save with PATCH" })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Configuration saved" })
      .waitFor();
    if ((await temperature(configBase)) !== 215)
      throw new Error("PATCH did not update mock RESTCONF data");

    await page.getByRole("heading", { name: "RPC operations" }).waitFor();
    await page.locator(".operation-list button").first().click();
    await page
      .getByRole("alert")
      .filter({ hasText: "returned HTTP 200" })
      .waitFor();
    if (pageErrors.length)
      throw new Error(`Browser errors: ${pageErrors.join("; ")}`);
    console.log(
      `${label} passed browser discovery, validation, PATCH and RPC checks.`,
    );
  } finally {
    await page.close();
  }
}

try {
  await access(path.join(root, "index.html"));
  await mock.listen(Number(configOrigin.port));
  staticServer = createServer(async (request, response) => {
    try {
      let urlPath = decodeURIComponent(
        new URL(request.url ?? "/", "http://localhost").pathname,
      );
      if (basePath) {
        if (urlPath !== basePath && !urlPath.startsWith(`${basePath}/`))
          throw new Error("Outside configured basePath");
        urlPath = urlPath.slice(basePath.length) || "/";
      }
      const relative = urlPath.replace(/^\/+/, "");
      let target = path.resolve(root, relative || "index.html");
      if (!target.startsWith(root)) throw new Error("Invalid path");
      if ((await stat(target)).isDirectory())
        target = path.join(target, "index.html");
      response.writeHead(200, {
        "Content-Type":
          contentTypes[path.extname(target)] ?? "application/octet-stream",
      });
      createReadStream(target).pipe(response);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });
  await new Promise((resolve, reject) => {
    staticServer.once("error", reject);
    staticServer.listen(0, "127.0.0.1", resolve);
  });
  const address = staticServer.address();
  if (!address || typeof address === "string")
    throw new Error("Static host did not bind a port");
  browser = await chromium.launch();
  if (requestedRoute === "all" || requestedRoute === "app") {
    await exerciseConsole(
      browser,
      `http://127.0.0.1:${address.port}${basePath}/`,
      "App Router",
      configBase,
      "app",
    );
  }
  if (requestedRoute === "all" || requestedRoute === "pages") {
    await exerciseConsole(
      browser,
      `http://127.0.0.1:${address.port}${basePath}/console/`,
      "Pages Router",
      configBase,
      "pages",
    );
  }
} finally {
  await browser?.close();
  if (staticServer?.listening)
    await new Promise((resolve) => staticServer.close(resolve));
  if (mock.server.listening) await mock.close();
}
