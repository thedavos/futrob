import { Platform, Share } from "react-native";

/** Laid-out size of the drawing: the export paints it at exactly that size. */
interface CardImageSize {
  readonly width: number;
  readonly height: number;
}

/** The part of the `react-native-svg` root the export needs. */
export interface CardImageSource {
  toDataURL(callback: (base64: string) => void, options?: CardImageSize): void;
}

/**
 * iOS terminates an app that offers «Save Image» without a photo-library usage description,
 * which this app does not declare. «Save to Files» stays available.
 */
const EXCLUDED_IOS_ACTIVITIES = ["com.apple.UIKit.activity.SaveToCameraRoll"];

/** Android's built-in share intent only carries text; iOS also takes the PNG. */
export const sharesCardImage = () => Platform.OS === "ios";

export async function sharePlayerCard({
  image,
  size,
  text,
}: {
  image: CardImageSource | null;
  size: CardImageSize;
  text: string;
}): Promise<void> {
  if (!sharesCardImage()) {
    await Share.share({ message: text });
    return;
  }
  const base64 = await new Promise<string>((resolve, reject) => {
    if (!image) return reject(new Error("The player card is not mounted"));
    image.toDataURL((data: string | undefined) => {
      if (data) resolve(data.replace(/\s+/g, ""));
      else reject(new Error("The player card could not be drawn"));
    }, size);
  });
  await Share.share(
    { url: `data:image/png;base64,${base64}` },
    { excludedActivityTypes: EXCLUDED_IOS_ACTIVITIES },
  );
}
