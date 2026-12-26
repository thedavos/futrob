import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";

/** Laid-out size of the drawing, in points. */
interface CardImageSize {
  readonly width: number;
  readonly height: number;
}

/** The part of the `react-native-svg` root the export needs. */
export interface CardImageSource {
  toDataURL(callback: (base64: string) => void, options?: CardImageSize): void;
}

interface CardDrawing {
  readonly image: CardImageSource | null;
  readonly size: CardImageSize;
}

const FILE_NAME = "futrob-player-card.png";
const MIME_TYPE = "image/png";

/**
 * iOS terminates an app that offers «Save Image» without a photo-library usage description,
 * which this app does not declare. «Save to Files» stays available.
 */
const EXCLUDED_IOS_ACTIVITIES = ["com.apple.UIKit.activity.SaveToCameraRoll"];

function drawCard({ image, size }: CardDrawing): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!image) return reject(new Error("The player card is not mounted"));
    const receive = (data: string | undefined) => {
      if (data) resolve(data.replace(/\s+/g, ""));
      else reject(new Error("The player card could not be drawn"));
    };
    // Both platforms paint at the laid-out size without scaling. iOS takes it in points;
    // Android would take pixels, and uses the view's own when none is given.
    if (Platform.OS === "ios") image.toDataURL(receive, size);
    else image.toDataURL(receive);
  });
}

/**
 * Shares the PNG of the card as drawn, with the design on screen. React Native's own share
 * only carries text on Android, so there the image travels as a file.
 */
export async function sharePlayerCard(drawing: CardDrawing): Promise<"shared" | "unavailable"> {
  if (Platform.OS === "ios") {
    await Share.share(
      { url: `data:${MIME_TYPE};base64,${await drawCard(drawing)}` },
      { excludedActivityTypes: EXCLUDED_IOS_ACTIVITIES },
    );
    return "shared";
  }
  if (!(await Sharing.isAvailableAsync())) return "unavailable";
  const file = new File(Paths.cache, FILE_NAME);
  const base64 = await drawCard(drawing);
  file.create({ overwrite: true });
  file.write(base64, { encoding: "base64" });
  await Sharing.shareAsync(file.uri, { mimeType: MIME_TYPE });
  return "shared";
}

/** Android's way out without sharing: the player picks a folder, so no permission is needed. */
export async function savePlayerCard(drawing: CardDrawing): Promise<"saved" | "cancelled"> {
  const base64 = await drawCard(drawing);
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (error instanceof Error && isPickerCancelled(error)) return "cancelled";
    throw error;
  }
  folder.createFile(FILE_NAME, MIME_TYPE).write(base64, { encoding: "base64" });
  return "saved";
}

/** Expo names the native `PickerCancelledException` this way. */
function isPickerCancelled(error: Error): boolean {
  return "code" in error && error.code === "ERR_PICKER_CANCELLED";
}
