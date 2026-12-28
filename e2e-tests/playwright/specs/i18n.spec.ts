import { expect, test, type Page } from "@playwright/test";
import { dashboardStorageState } from "../../runner/dashboard-storage-state.ts";

// This standalone spec does not need a mobile run or its .storage-state.json.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("runner sign-in", () => {
  test.use({
    storageState: dashboardStorageState({
      accessToken: "test-access",
      refreshToken: "test-refresh",
    }),
  });

  test("sets English alongside the session cookies", async ({ context }) => {
    const cookies = await context.cookies("http://localhost:3000/team/apps");
    expect(cookies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "access_token", value: "test-access" }),
        expect.objectContaining({
          name: "refresh_token",
          value: "test-refresh",
        }),
        expect.objectContaining({
          name: "measure_locale",
          value: "en",
          httpOnly: false,
        }),
      ]),
    );
  });
});

test("Chinese docs search prioritizes the exact SDK title and rejects unrelated text", async ({
  page,
}) => {
  await page.goto("/docs/hosting");
  const search = page.getByRole("button", { name: /^搜索/ });
  const dialog = page.getByRole("dialog", { name: "搜索" });
  const input = dialog.getByRole("combobox");
  await search.click();
  await input.fill("Kotlin Multiplatform");
  await expect(dialog.getByRole("option").first()).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await input.press("Enter");
  await expect
    .soft(page)
    .toHaveURL("/docs/getting-started/kotlin-multiplatform");

  await search.click();
  const response = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return (
      url.pathname === "/docs/search" &&
      url.searchParams.get("query") === "zzzxywwqq"
    );
  });
  await input.fill("zzzxywwqq");
  expect((await response).ok()).toBe(true);
  await expect(dialog.getByText("未找到结果")).toBeVisible();
  await expect(dialog.getByRole("option")).toHaveCount(0);
});

test("docs chat keeps the conversation and draft when another tab switches languages", async ({
  page,
  context,
}) => {
  const question = "怎样自部署？";
  const answer = "请先准备一台虚拟机。";
  const draft = "需要多少内存？";
  let submissions = 0;
  await page.route("**/docs/chat", async (route) => {
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ status: 204 });
    if (method !== "POST") return route.abort();
    submissions++;
    const chunks = [
      { type: "start", messageId: "reply" },
      { type: "text-start", id: "text" },
      { type: "text-delta", id: "text", delta: answer },
      { type: "text-end", id: "text" },
      { type: "finish" },
    ];
    await route.fulfill({
      contentType: "text/event-stream",
      headers: { "x-vercel-ai-ui-message-stream": "v1" },
      body:
        chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") +
        "data: [DONE]\n\n",
    });
  });

  await page.goto("/docs/hosting");
  await page.getByRole("button", { name: "询问 AI" }).click();
  const input = page.getByPlaceholder("提问");
  await input.fill(question);
  await input.press("Enter");
  await expect(page.getByText(answer, { exact: true })).toBeVisible();
  await expect(page.getByText(question, { exact: true })).toBeVisible();
  await input.fill(draft);

  const dashboard = await context.newPage();
  await dashboard.goto("/sandbox/overview");
  await dashboard.getByRole("button", { name: "Switch to English" }).click();
  await expect(dashboard.locator("html")).toHaveAttribute("lang", "en");
  await page.bringToFront();
  // Headless Chromium can keep both tabs focused.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const trigger = page.getByRole("button", { name: "Ask AI" });
  await expect(trigger).toBeAttached();
  if ((await trigger.getAttribute("data-state")) === "closed") {
    await trigger.click();
  }
  await expect(page.getByText(question, { exact: true })).toBeVisible();
  await expect(page.getByText(answer, { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder("Ask a question")).toHaveValue(draft);
  expect(submissions).toBe(1);
});

async function expectIssuePath(page: Page, path: string) {
  const href = await page
    .locator('a[href^="https://github.com/measure-sh/measure/issues/new?"]')
    .getAttribute("href");
  const params = new URL(href!).searchParams;
  for (const field of ["title", "body"]) {
    expect(params.get(field)).toContain(path);
    expect(params.get(field)).not.toMatch(/\/docs\/(en|zh-CN)\//);
  }
}

for (const locale of ["zh-CN", "en"]) {
  const english = locale === "en";
  test.describe(english ? "English preference" : "default Chinese", () => {
    test.beforeEach(async ({ context, baseURL }) => {
      if (english) {
        await context.addCookies([
          { name: "measure_locale", value: "en", url: baseURL! },
        ]);
      }
    });

    test("docs keep folder choices and public issue links across article navigation", async ({
      page,
    }) => {
      await page.goto("/docs/hosting");
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expectIssuePath(page, "/docs/hosting");

      const sidebar = page.locator("#nd-sidebar");
      const start = sidebar.getByRole("button", {
        name: english ? "Getting Started" : "快速入门",
      });
      const api = sidebar.getByRole("button", {
        name: english ? "REST API Reference" : "REST API 参考",
      });
      await expect(start).toHaveAttribute("aria-expanded", "true");
      await expect(api).toHaveAttribute("aria-expanded", "false");
      await start.click();
      await api.click();
      await sidebar.locator('a[href="/docs/logs"]').click();

      await expect(page).toHaveURL("/docs/logs");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        english ? "Logging" : "日志",
      );
      await expect(start).toHaveAttribute("aria-expanded", "false");
      await expect(api).toHaveAttribute("aria-expanded", "true");
      await expectIssuePath(page, "/docs/logs");
    });

    for (const path of ["/missing", "/docs/no-such-doc"]) {
      test(`${path} returns a localized 404`, async ({ page }) => {
        const response = await page.goto(path);
        expect(response?.status()).toBe(404);
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        await expect(
          page.getByText(
            english
              ? "Sorry, we couldn't find the page you were looking for..."
              : "抱歉，找不到你要访问的页面。",
            { exact: true },
          ),
        ).toBeVisible();
      });
    }
  });
}
