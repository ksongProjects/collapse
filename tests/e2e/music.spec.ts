import { expect, test, type Page } from "@playwright/test";

async function openGame(page: Page) {
  await page.route("**/api/**", (route) =>
    route.fulfill({ json: { records: [], total: 0, nextOffset: null, player: null } }),
  );
  // Block sound until the first interaction, like browsers do for visitors.
  await page.addInitScript(() => {
    // Playwright's own calls count as user activation, so real clicks are tracked here.
    let hasInteracted = false;
    window.addEventListener("pointerup", () => (hasInteracted = true), true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      return hasInteracted
        ? play.call(this)
        : Promise.reject(new DOMException("Blocked", "NotAllowedError"));
    };
  });
  await page.goto("/");
  await expect(page.getByText("In Play")).toBeVisible();
}

function getState(page: Page) {
  return page.locator("audio").evaluate((audio: HTMLAudioElement) => ({
    src: audio.getAttribute("src"),
    isMoving: !audio.paused && audio.currentTime > 0,
  }));
}

test("starts on the first interaction, loops and switches tracks", async ({ page }) => {
  await openGame(page);
  expect(await getState(page)).toMatchObject({ isMoving: false });

  await page.getByLabel("Puzzle board").click();
  await expect
    .poll(() => getState(page))
    .toEqual({ src: "/music/cozy-puzzle-1.mp3", isMoving: true });

  // It starts over at the end instead of stopping.
  const audio = page.locator("audio");
  await audio.evaluate((element: HTMLAudioElement) => {
    element.currentTime = element.duration - 0.3;
  });
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime))
    .toBeLessThan(5);
  await expect.poll(() => getState(page)).toMatchObject({ isMoving: true });

  await page.getByRole("combobox", { name: "Track" }).click();
  await page.getByRole("option", { name: /Space Ranger/ }).click();
  await expect
    .poll(() => getState(page))
    .toMatchObject({ src: "/music/space-ranger.mp3", isMoving: true });

  const volumes: number[] = [];

  for (const level of ["medium", "high", "low"]) {
    const button = page.getByRole("button", { name: `Music volume: ${level}` });
    await expect(button).toBeVisible();
    volumes.push(await audio.evaluate((element: HTMLAudioElement) => element.volume));
    await button.click();
  }

  const [medium, high, low] = volumes;
  expect(low).toBeLessThan(medium);
  expect(medium).toBeLessThan(high);

  await page.getByRole("link", { name: "View full leaderboard" }).click();
  await expect(page).toHaveURL(/leaderboard/);
  expect(await getState(page)).toMatchObject({ isMoving: true });
});

test("the play button works as the first interaction, and a pause is remembered", async ({
  page,
}) => {
  await openGame(page);
  await page.getByRole("button", { name: "Play music" }).click();
  await expect.poll(() => getState(page)).toMatchObject({ isMoving: true });
  await page.getByRole("button", { name: "Pause music" }).click();
  await expect.poll(() => getState(page)).toMatchObject({ isMoving: false });

  await page.reload();
  await expect(page.getByText("In Play")).toBeVisible();
  await page.getByLabel("Puzzle board").click();
  await page.waitForTimeout(300);
  expect(await getState(page)).toMatchObject({ isMoving: false });
});
