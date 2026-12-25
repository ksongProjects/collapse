import { expect, test, type Page } from "@playwright/test";

const PAGE_SIZE = 50;

async function mockRecords(page: Page, totals: Record<string, number>) {
  await page.route("**/api/leaderboard/records?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const isArchive = params.get("view") === "archive";
    const difficulty = `${isArchive ? "archive-" : ""}${params.get("difficulty")}`;
    const offset = Number(params.get("offset"));
    const query = (params.get("q") ?? "").toLowerCase();
    const matches = Array.from({ length: totals[difficulty] ?? 0 }, (_, index) => ({
      id: `${difficulty}-${index}`,
      playerName: index % 100 === 41 ? `Zed${index}` : `P${index + 1}`,
      difficulty,
      clickCount: 30,
      completionTimeMs: 14_007 + index * 13,
      createdAt: "2026-03-31T00:00:00.000Z",
      rank: index + 1,
    })).filter((record) => record.playerName.toLowerCase().includes(query));
    const records = matches.slice(offset, offset + PAGE_SIZE);

    await route.fulfill({
      json: {
        records,
        total: matches.length,
        nextOffset: records.length === PAGE_SIZE ? offset + PAGE_SIZE : null,
      },
    });
  });
}

test("scrolls through every record while rendering only a few rows", async ({ page }) => {
  await mockRecords(page, { easy: 1000 });
  await page.goto("/leaderboard");

  const list = page.getByRole("region", { name: "Leaderboard records" });
  const rows = list.getByRole("listitem");

  await expect(page.getByText("1,000 wins")).toBeVisible();
  await expect(rows.first()).toContainText("00:14.007");

  await expect(async () => {
    await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect(list.getByText("#1000", { exact: true })).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 20_000, intervals: [50] });

  expect(await rows.count()).toBeLessThan(60);

  // The page itself must not scroll, only the list.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
    ),
  ).toBe(0);
});

test("switches difficulty tabs and filters by player name", async ({ page }) => {
  await mockRecords(page, { easy: 200, medium: 3, hard: 0, "archive-easy": 30 });
  await page.goto("/leaderboard?difficulty=medium");

  await expect(page.getByRole("tab", { name: "Medium" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("3 wins")).toBeVisible();

  await page.getByRole("tab", { name: "Medium" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Hard" })).toBeFocused();
  await expect(page.getByText("No wins saved for this difficulty yet.")).toBeVisible();

  await page.getByRole("tab", { name: "Easy" }).click();
  await expect(page).toHaveURL(/difficulty=easy/);
  await expect(page.getByText("200 wins")).toBeVisible();

  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page).toHaveURL(/view=archive&difficulty=easy/);
  await expect(page.getByText("30 wins")).toBeVisible();
  await page.getByRole("button", { name: "Season 2" }).click();
  await expect(page.getByText("200 wins")).toBeVisible();

  await page.getByRole("searchbox", { name: "Filter by player name" }).fill("zed");
  await expect(page.getByText("2 wins")).toBeVisible();
  await expect(page.getByText("#142", { exact: true })).toBeVisible();

  await page.getByRole("searchbox").fill("nobody");
  await expect(page.getByText('No players match "nobody".')).toBeVisible();
});

test("shows an error and retries", async ({ page }) => {
  let fail = true;
  await mockRecords(page, { easy: 2 });
  await page.route("**/api/leaderboard/records?*", (route) =>
    fail ? route.fulfill({ status: 500, json: {} }) : route.fallback(),
  );
  await page.goto("/leaderboard");

  await expect(page.getByText("Could not load the leaderboard.")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("2 wins")).toBeVisible();
});
