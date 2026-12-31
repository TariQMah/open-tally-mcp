// Only for .vue files, which `bun lint` cannot read itself. Everything else uses bunfig.toml.
// The file name is deliberate: an eslint.config.js would take over TypeScript files too.
import tsParser from "@typescript-eslint/parser";
import vue from "eslint-plugin-vue";

export default [
  ...vue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: tsParser } },
    // Layout is the formatter's job.
    rules: {
      "vue/html-self-closing": "off",
      "vue/max-attributes-per-line": "off",
      "vue/singleline-html-element-content-newline": "off",
      "vue/html-closing-bracket-newline": "off",
      "vue/html-indent": "off",
    },
  },
];
