import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLatestRelease, RELEASE_REPOS } from "@/services/githubReleases";

function releasePayload(tag: string) {
  return {
    tag_name: tag,
    name: tag,
    published_at: "2026-12-01T00:00:00Z",
    html_url: `https://github.com/${RELEASE_REPOS.desktop}/releases/tag/${tag}`,
    prerelease: false,
    body: "",
    assets: [
      {
        name: `ARIS-${tag}-setup.exe`,
        size: 1024,
        browser_download_url: `https://example.test/${tag}.exe`,
        content_type: "application/x-msdownload",
        download_count: 0,
      },
    ],
  };
}

describe("latest client release refresh", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("bypasses the release cache when a refresh is requested", async () => {
    const values = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
    values.set(
      `aris:github-release:${RELEASE_REPOS.desktop}`,
      JSON.stringify({
        at: Date.now(),
        release: releasePayload("v-cached"),
      }),
    );
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => releasePayload("v-latest"),
    });

    vi.stubGlobal("window", { localStorage });
    vi.stubGlobal("fetch", fetchMock);

    const cached = await fetchLatestRelease("desktop");
    const refreshed = await fetchLatestRelease("desktop", true);

    expect(cached.tag).toBe("v-cached");
    expect(refreshed.tag).toBe("v-latest");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
