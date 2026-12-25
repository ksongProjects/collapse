import { expect, test } from "@playwright/test";

test("plays, switches, mutes and remembers the music", async ({ page }) => {
  await page.route("**/api/**", (route) =>
    route.fulfill({ json: { records: [], total: 0, nextOffset: null, player: null } }),
  );
  const requested: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/music/")) {
      requested.push(new URL(request.url()).pathname);
    }
  });
  await page.goto("/");

  const audio = page.locator("audio");
  const state = () =>
    audio.evaluate((element: HTMLAudioElement) => ({
      src: element.getAttribute("src"),
      isMoving: !element.paused && element.currentTime > 0,
      isMuted: element.muted,
      loop: element.loop,
    }));
  await expect(page.getByText("Cozy Puzzle In-Game 1").first()).toBeVisible();
  expect(requested).toEqual([]);

  await page.getByRole("button", { name: "Play music" }).click();
  await expect.poll(state).toEqual({
    src: "/music/cozy-puzzle-1.mp3",
    isMoving: true,
    isMuted: false,
    loop: true,
  });

  // It starts over at the end instead of stopping.
  await audio.evaluate((element: HTMLAudioElement) => {
    element.currentTime = element.duration - 0.3;
  });
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime))
    .toBeLessThan(5);
  await expect.poll(state).toMatchObject({ isMoving: true });

  await page.getByRole("button", { name: "Track list" }).click();
  await page.getByRole("button", { name: /Space Ranger/ }).click();
  await expect.poll(state).toMatchObject({ src: "/music/space-ranger.mp3", isMoving: true });

  await page.getByRole("button", { name: "Mute music" }).click();
  await expect.poll(state).toMatchObject({ isMuted: true, isMoving: true });
  await page.getByLabel("Music volume").fill("70");
  await expect.poll(state).toMatchObject({ isMuted: false });

  await page.getByRole("link", { name: "View full leaderboard" }).click();
  await expect(page).toHaveURL(/leaderboard/);
  expect((await state()).isMoving).toBe(true);

  await page.getByRole("button", { name: "Pause music" }).click();
  await expect.poll(state).toMatchObject({ isMoving: false });

  await page.reload();
  await expect(page.getByLabel("Music volume")).toHaveValue("70");
  await expect(page.locator(".music-title")).toContainText("Space Ranger");
  expect((await state()).isMoving).toBe(false);
});
