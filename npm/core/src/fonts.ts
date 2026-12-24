// System font enumeration exposed by the host runtime.

import { listNativeFonts } from "./native";

export function listFonts(): string[] {
  return listNativeFonts();
}
