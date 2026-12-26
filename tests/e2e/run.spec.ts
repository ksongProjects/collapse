import { expect, test, type Page } from "@playwright/test";

// Three horizontal bands: clear them from the top, one tap each.
const BOARD = Array.from({ length: 12 }, (_, row) => Array(12).fill(Math.floor(row / 4)));

interface SentRun {
  runId: string;
  moves: Array<{ row: number; col: number; time: number }>;
}

async function mockServer(page: Page) {
  const sent: { finish?: SentRun; save?: object } = {};

  await page.route("**/api/leaderboard?*", (route) => route.fulfill({ json: { records: [] } }));
  await page.route("**/api/runs", (route) =>
    route.fulfill({ status: 201, json: { runId: "run-1", board: BOARD } }),
  );
  await page.route("**/api/runs/finish", (route) => {
    sent.finish = route.request().postDataJSON();
    return route.fulfill({ json: { best: { isGuest: true, previousBest: null } } });
  });
  await page.route("**/api/leaderboard", (route) => {
    sent.save = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { record: {} } });
  });

  return sent;
}

async function cellPositions(page: Page) {
  const canvas = page.getByLabel("Puzzle board");
  await expect(page.getByText("In Play")).toBeVisible();
  // Moves are ignored until the clock starts, two frames after the board is ready.
  await page.waitForTimeout(150);
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;

  return [1, 5, 9].map((row) => ({
    x: box.x + box.width / 2,
    y: box.y + ((row + 0.5) * box.height) / 12,
  }));
}

test("counts a mouse move on press and saves the verified run", async ({ page }) => {
  const sent = await mockServer(page);
  await page.goto("/");

  for (const { x, y } of await cellPositions(page)) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.up();
  }

  await expect(page.getByText("You Win")).toBeVisible();
  await expect.poll(() => sent.finish?.moves.length).toBe(3);
  expect(sent.finish?.moves.map((move) => move.row)).toEqual([1, 5, 9]);

  await page.getByLabel("Submit your win").fill("Ada");
  await page.getByRole("button", { name: "Save Win" }).click();
  await expect(page.getByText("Saved Ada to the Easy leaderboard.")).toBeVisible();
  expect(sent.save).toEqual({ runId: "run-1", playerName: "Ada" });
});

test("shows why a run was not verified", async ({ page }) => {
  await mockServer(page);
  await page.route("**/api/runs/finish", (route) =>
    route.fulfill({ status: 422, json: { error: "This run could not be verified." } }),
  );
  await page.goto("/");

  for (const { x, y } of await cellPositions(page)) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(80);
  }

  await page.getByLabel("Submit your win").fill("Ada");
  await page.getByRole("button", { name: "Save Win" }).click();
  await expect(page.getByText("This run could not be verified.")).toBeVisible();
});

test("stays playable but unranked when the server is unreachable", async ({ page }) => {
  await mockServer(page);
  await page.route("**/api/runs", (route) => route.abort());
  await page.goto("/");

  await expect(page.getByText("the win cannot be saved")).toBeVisible();
  await expect(page.getByText("In Play")).toBeVisible();
});

test("compares a guest's win with their best in this browser", async ({ page }) => {
  await mockServer(page);
  await page.goto("/");

  for (const note of [/First win here/, /The same clicks as your best|New personal best, the same clicks/]) {
    for (const { x, y } of await cellPositions(page)) {
      await page.mouse.click(x, y);
      await page.waitForTimeout(80);
    }

    await expect(page.getByText(note)).toBeVisible();
    await page.getByRole("button", { name: "New Game" }).last().click();
    await expect(page.getByText("You Win")).toBeHidden();
  }
});

test("switches to the daily board and its leaderboard", async ({ page }) => {
  await mockServer(page);
  await page.goto("/");
  await expect(page.getByText("In Play")).toBeVisible();

  const dailyRun = page.waitForRequest("**/api/runs");
  await page.getByRole("button", { name: "Daily" }).click();

  expect((await dailyRun).postDataJSON()).toEqual({ difficulty: "easy", daily: true });
  await expect(page.getByRole("heading", { name: "Daily Easy wins" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View full leaderboard" })).toHaveAttribute(
    "href",
    "/leaderboard?view=daily&difficulty=easy",
  );
});

test("creates an account and saves under its name", async ({ page }) => {
  const sent = await mockServer(page);
  let credentials: unknown;
  await page.route("**/api/account/signup", (route) => {
    credentials = route.request().postDataJSON();
    return route.fulfill({
      status: 201,
      json: { player: { id: "ada", name: "Ada", isAdmin: false } },
    });
  });
  await page.goto("/");

  await page.getByRole("button", { name: "Sign in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create an account" }).click();
  await dialog.getByLabel("Name").fill("Ada");
  await dialog.getByLabel("Password").fill("test-password");
  await dialog.getByRole("button", { name: "Create account" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText("Playing as Ada")).toBeVisible();
  expect(credentials).toEqual({ name: "Ada", password: "test-password" });

  for (const { x, y } of await cellPositions(page)) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(80);
  }

  await expect(page.getByLabel("Submit your win")).toHaveValue("Ada");
  await page.getByRole("button", { name: "Save Win" }).click();
  await expect.poll(() => sent.save).toEqual({ runId: "run-1", playerName: "Ada" });
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 740 } });

  test("plays taps but not swipes", async ({ page }) => {
    const sent = await mockServer(page);
    await page.goto("/");
    const cells = await cellPositions(page);
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x: cells[0].x, y }],
      });

    await touch("touchStart", cells[2].y);
    for (let step = 1; step <= 6; step += 1) {
      await touch("touchMove", cells[2].y - step * 15);
    }
    // Pause before lifting: while the page still glides, browsers use a tap to stop it.
    await page.waitForTimeout(300);
    await touch("touchMove", cells[2].y - 91);
    await touch("touchEnd");
    await page.waitForTimeout(200);
    await expect(page.getByText("0 clicks")).toBeVisible();

    for (const { x, y } of await cellPositions(page)) {
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(80);
    }

    await expect(page.getByText("You Win")).toBeVisible();
    await expect.poll(() => sent.finish?.moves.length).toBe(3);
  });
});
