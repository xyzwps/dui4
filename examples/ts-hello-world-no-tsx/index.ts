import { Button, getTheme, mount, signal, Text, View } from "@dui4/core";

function Counter() {
  const t = getTheme();
  const count = signal(0);

  return View(
    {
      direction: "column",
      justify: "center",
      align: "center",
      gap: 18,
      width: "100%",
      height: "100%",
      background: t.colors.background,
    },
    [
      Text(`点击 ${count()} 次`, { fontSize: 22, color: t.colors.text }),
      Button(
        {
          padding: { top: 12, right: 22, bottom: 12, left: 22 },
          fontSize: 18,
          onPress: () => count((n) => n + 1),
        },
        "点我 +1",
      ),
      Button(
        {
          background: t.colors.surface,
          color: t.colors.text,
          padding: { top: 8, right: 14, bottom: 8, left: 14 },
          fontSize: 14,
          onPress: () => count(0),
        },
        "归零",
      ),
    ],
  );
}

mount(Counter, { title: "dui4 · 计数器（无 TSX）", width: 900, height: 520 });
