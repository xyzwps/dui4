// Ant Design style custom window title bar; pair with `decorations: false` in mount options.
// Shows the dui4 logo in the brand slot by default; override it via `icon`.

import type { Color } from "@dui4/core/spec";
import { closeWindow, minimizeWindow, toggleMaximizeWindow, windowMaximized } from "@dui4/solid";
import type { Element as SolidElement } from "solid-js";
import { Show } from "solid-js";
import { Icon, Label, transparent } from "../internal";
import { antdTheme } from "../theme";
import { Logo } from "./Logo";

export interface TitleBarProps {
  title?: string;
  icon?: SolidElement;
  extra?: SolidElement;
  height?: number;
}

interface CaptionButtonProps {
  windowRole: "minimize" | "maximize" | "close";
  icon: "minimize" | "maximize" | "restore" | "close";
  height: number;
  onPress: () => void;
}

const CLOSE_HOVER: Color = "#c42b1c";
const CLOSE_ACTIVE: Color = "#b22a1f";

function CaptionButton(props: CaptionButtonProps): SolidElement {
  const t = () => antdTheme();
  const close = () => props.windowRole === "close";
  return (
    <button
      windowRole={props.windowRole}
      background={{
        normal: transparent,
        hover: close() ? CLOSE_HOVER : t().fillSecondary,
        active: close() ? CLOSE_ACTIVE : t().fillTertiary,
      }}
      width={46}
      height={props.height}
      padding={0}
      margin={0}
      radius={0}
      justify="center"
      onPress={props.onPress}
    >
      <Icon name={props.icon} size={16} />
    </button>
  );
}

export function TitleBar(props: TitleBarProps): SolidElement {
  const t = () => antdTheme();
  const height = () => props.height ?? 36;

  return (
    <view direction="column" width="100%">
      <view direction="row" width="100%" height={height()} background={t().bgContainer}>
        <view
          direction="row"
          windowRole="drag"
          align="center"
          gap={8}
          grow={1}
          width={1}
          height="100%"
          padding={{ top: 0, right: 8, bottom: 0, left: 12 }}
        >
          <view direction="row" align="center" gap={8}>
            {props.icon ?? <Logo size={16} />}
            <Show when={props.title !== undefined}>
              <Label fontSize={13} color={t().text} fontWeight={500} lineHeight={20} wrap={false}>
                {props.title}
              </Label>
            </Show>
          </view>
        </view>
        {/* Extra actions live outside the drag region so their clicks reach the app. */}
        <Show when={props.extra}>{props.extra}</Show>
        <CaptionButton windowRole="minimize" icon="minimize" height={height()} onPress={minimizeWindow} />
        <CaptionButton
          windowRole="maximize"
          icon={windowMaximized() ? "restore" : "maximize"}
          height={height()}
          onPress={toggleMaximizeWindow}
        />
        <CaptionButton windowRole="close" icon="close" height={height()} onPress={closeWindow} />
      </view>
      <view width="100%" height={1} background={t().borderSecondary} />
    </view>
  );
}
