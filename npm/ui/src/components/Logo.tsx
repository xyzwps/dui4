// dui4 brand logo. Master artwork lives at repo root assets/dui4.svg with a
// rasterizer in assets/gen-logo.ts; the PNG ships inside @dui4/ui assets.

import type { Element as SolidElement } from "solid-js";
import { DUI4_LOGO_SRC } from "../internal";

export interface LogoProps {
  size?: number;
}

export function Logo(props: LogoProps): SolidElement {
  const size = () => props.size ?? 16;
  return <image src={DUI4_LOGO_SRC} width={size()} height={size()} fit="contain" />;
}
