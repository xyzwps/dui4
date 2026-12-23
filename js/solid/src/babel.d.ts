declare module "@babel/core" {
  export interface TransformOptions {
    filename?: string;
    babelrc?: boolean;
    configFile?: boolean;
    presets?: unknown[];
    plugins?: unknown[];
    sourceMaps?: boolean;
  }
  export interface BabelFileResult {
    code: string | null | undefined;
  }
  export function transformSync(code: string, options?: TransformOptions): BabelFileResult | null;
}

declare module "@babel/preset-typescript" {
  const preset: unknown;
  export default preset;
}

declare module "@solidjs/babel-plugin" {
  const plugin: unknown;
  export default plugin;
}
