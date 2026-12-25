import type { FullConfig } from "@playwright/test";

/** The dev server reloads open pages when it first compiles another route, so compile them up front. */
export default async function globalSetup(config: FullConfig) {
  const { baseURL } = config.projects[0].use;

  for (const path of ["/", "/leaderboard", "/api/account", "/api/leaderboard"]) {
    await fetch(new URL(path, baseURL));
  }
}
