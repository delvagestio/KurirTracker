import module from "node:module";
import { resolveSync } from "./ts-test-loader.mjs";

if (typeof module.registerHooks === "function") {
  module.registerHooks({ resolve: resolveSync });
} else {
  module.register("./ts-test-loader.mjs", import.meta.url);
}
