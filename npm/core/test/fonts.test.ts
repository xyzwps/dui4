import { afterEach, expect, test } from "bun:test";
import { listFonts } from "../src/fonts";
import type { Dui4Host } from "../src/native";
import { PROTOCOL_VERSION } from "../src/protocol";

afterEach(() => {
  delete (globalThis as unknown as { __dui4Host?: Dui4Host }).__dui4Host;
});

test("listFonts decodes the host JSON list and drops invalid entries", () => {
  const host = {
    protocolVersion: () => PROTOCOL_VERSION,
    listFonts: () => JSON.stringify(["Consolas", "", 42, "Microsoft YaHei"]),
  } as unknown as Dui4Host;
  (globalThis as unknown as { __dui4Host?: Dui4Host }).__dui4Host = host;

  expect(listFonts()).toEqual(["Consolas", "Microsoft YaHei"]);
});
