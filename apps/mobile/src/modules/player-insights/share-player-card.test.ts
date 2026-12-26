import { Platform, Share } from "react-native";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sharePlayerCard, type CardImageSource } from "./share-player-card";

const platform = Platform.OS;
const size = { width: 300, height: 375 };

function drawing(base64: string) {
  const toDataURL = vi.fn<CardImageSource["toDataURL"]>((callback) => callback(base64));
  return { toDataURL };
}

afterEach(() => {
  Platform.OS = platform;
  vi.restoreAllMocks();
});

describe("sharePlayerCard", () => {
  it("shares the PNG on iOS without the action that needs photo-library access", async () => {
    Platform.OS = "ios";
    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    const image = drawing("iVBO\nRw0K\n");

    await sharePlayerCard({ image, size, text: "card" });

    expect(image.toDataURL).toHaveBeenCalledWith(expect.any(Function), size);
    expect(share).toHaveBeenCalledWith(
      { url: "data:image/png;base64,iVBORw0K" },
      { excludedActivityTypes: ["com.apple.UIKit.activity.SaveToCameraRoll"] },
    );
  });

  it("shares the text summary on Android", async () => {
    Platform.OS = "android";
    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    await sharePlayerCard({ image: drawing("x"), size, text: "card" });
    expect(share).toHaveBeenCalledWith({ message: "card" });
  });

  it("fails instead of sharing an empty image", async () => {
    Platform.OS = "ios";
    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    await expect(sharePlayerCard({ image: drawing(""), size, text: "card" })).rejects.toThrow();
    expect(share).not.toHaveBeenCalled();
  });
});
