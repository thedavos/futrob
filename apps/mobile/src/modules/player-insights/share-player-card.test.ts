import { Directory } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { writtenFiles } from "../../../test/expo-file-system";
import { savePlayerCard, sharePlayerCard, type CardImageSource } from "./share-player-card";

const platform = Platform.OS;
const size = { width: 300, height: 375 };
const PNG = { content: "iVBORw0K", encoding: "base64" };

function drawing(base64 = "iVBO\nRw0K\n") {
  return { toDataURL: vi.fn<CardImageSource["toDataURL"]>((callback) => callback(base64)) };
}

afterEach(() => {
  Platform.OS = platform;
  writtenFiles.clear();
  vi.restoreAllMocks();
});

describe("sharePlayerCard", () => {
  it("shares the PNG on iOS without the action that needs photo-library access", async () => {
    Platform.OS = "ios";
    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    const image = drawing();

    expect(await sharePlayerCard({ image, size })).toBe("shared");

    expect(image.toDataURL).toHaveBeenCalledWith(expect.any(Function), size);
    expect(share).toHaveBeenCalledWith(
      { url: "data:image/png;base64,iVBORw0K" },
      { excludedActivityTypes: ["com.apple.UIKit.activity.SaveToCameraRoll"] },
    );
  });

  it("shares the PNG as a file on Android, drawn at the view's own pixels", async () => {
    Platform.OS = "android";
    const text = vi.spyOn(Share, "share");
    const share = vi.spyOn(Sharing, "shareAsync");
    const image = drawing();

    expect(await sharePlayerCard({ image, size })).toBe("shared");
    // A second card replaces the first.
    await sharePlayerCard({ image, size });

    expect(image.toDataURL).toHaveBeenCalledWith(expect.any(Function));
    const uri = "file:///cache/futrob-player-card.png";
    expect(share).toHaveBeenLastCalledWith(uri, { mimeType: "image/png" });
    expect([...writtenFiles]).toEqual([[uri, PNG]]);
    expect(text).not.toHaveBeenCalled();
  });

  it("says when Android cannot share files", async () => {
    Platform.OS = "android";
    vi.spyOn(Sharing, "isAvailableAsync").mockResolvedValue(false);
    const share = vi.spyOn(Sharing, "shareAsync");
    expect(await sharePlayerCard({ image: drawing(), size })).toBe("unavailable");
    expect(share).not.toHaveBeenCalled();
  });

  it.each(["ios", "android"] as const)("fails on %s instead of sharing nothing", async (os) => {
    Platform.OS = os;
    const text = vi.spyOn(Share, "share");
    const file = vi.spyOn(Sharing, "shareAsync");
    await expect(sharePlayerCard({ image: drawing(""), size })).rejects.toThrow();
    expect(text).not.toHaveBeenCalled();
    expect(file).not.toHaveBeenCalled();
  });
});

describe("savePlayerCard", () => {
  it("writes the PNG to the folder the player picks", async () => {
    Platform.OS = "android";
    expect(await savePlayerCard({ image: drawing(), size })).toBe("saved");
    expect([...writtenFiles]).toEqual([["content://chosen/futrob-player-card.png", PNG]]);
  });

  it("treats closing the folder picker as a choice, and anything else as a failure", async () => {
    Platform.OS = "android";
    const pick = vi.spyOn(Directory, "pickDirectoryAsync");
    pick.mockRejectedValueOnce(
      Object.assign(new Error("cancelled"), { code: "ERR_PICKER_CANCELLED" }),
    );
    expect(await savePlayerCard({ image: drawing(), size })).toBe("cancelled");
    pick.mockRejectedValueOnce(new Error("no picker"));
    await expect(savePlayerCard({ image: drawing(), size })).rejects.toThrow("no picker");
    expect(writtenFiles.size).toBe(0);
  });
});
