// Ant Design style Switch.

import type { Element as SolidElement } from "solid-js";
import { antdTheme } from "../theme";

export interface SwitchProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  size?: "small" | "middle";
}

export function Switch(props: SwitchProps): SolidElement {
  const t = () => antdTheme();
  const checked = () => Boolean(props.checked);
  const small = () => props.size === "small";
  const width = () => (small() ? 28 : 44);
  const height = () => (small() ? 16 : 22);
  const thumb = () => (small() ? 12 : 18);

  const trackBg = () => {
    const theme = t();
    if (props.disabled) return checked() ? theme.fillSecondary : theme.bgContainerDisabled;
    return checked() ? theme.primary : theme.textQuaternary;
  };
  const hoverBg = () => {
    const theme = t();
    if (props.disabled) return trackBg();
    return checked() ? theme.primaryHover : theme.textTertiary;
  };
  const activeBg = () => {
    const theme = t();
    if (props.disabled) return trackBg();
    return checked() ? theme.primaryActive : theme.textQuaternary;
  };

  const handlePress = () => {
    if (props.disabled) return;
    props.onChange?.(!checked());
  };

  return (
    <button
      background={trackBg()}
      hoverBackground={hoverBg()}
      activeBackground={activeBg()}
      padding={2}
      margin={0}
      width={width()}
      height={height()}
      radius={9999}
      justify={checked() ? "end" : "start"}
      onPress={props.disabled ? undefined : handlePress}
    >
      <view width={thumb()} height={thumb()} radius={9999} background={t().white} />
    </button>
  );
}
