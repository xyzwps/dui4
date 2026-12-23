import { Button, Text, View, mount, signal } from "@nui/core";

const BG: [number, number, number, number] = [0.11, 0.11, 0.13, 1];
const PRIMARY: [number, number, number, number] = [232 / 255, 232 / 255, 240 / 255, 1];
const RESET_BG: [number, number, number, number] = [0.24, 0.26, 0.33, 1];
const RESET_FG: [number, number, number, number] = [220 / 255, 222 / 255, 232 / 255, 1];

function Counter() {
  const count = signal(0);
  return View(
    {
      direction: "column",
      justify: "center",
      align: "center",
      gap: 18,
      width: "100%",
      height: "100%",
      background: BG,
    },
    [
      Text(`点击 ${count()} 次`, { sizePx: 22, color: PRIMARY }),
      Button(
        {
          padding: { top: 12, right: 22, bottom: 12, left: 22 },
          sizePx: 18,
          onPress: () => count((n) => n + 1),
        },
        "点我 +1",
      ),
      Button(
        {
          background: RESET_BG,
          color: RESET_FG,
          padding: { top: 8, right: 14, bottom: 8, left: 14 },
          sizePx: 14,
          onPress: () => count(0),
        },
        "归零",
      ),
    ],
  );
}

mount(Counter, { title: "nui P4 · TS 计数器", width: 900, height: 520 });
