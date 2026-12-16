// Size and complexity limits (pre-merge `lint` job). Only these rules are on: style and
// correctness checks are not part of this gate yet.
//
// eslint-suppressions.json is the baseline: the violations that existed when the limits landed,
// counted per file and rule. A new violation, or one more in a file that already has some, fails
// the gate. When you split a component or a file, run `npm run lint:prune` to shrink the baseline;
// never regenerate it to let a PR through.
export default [
  {
    ignores: ["public/**", ".cache/**", "node_modules/**", "e2e/**", "static/**"],
  },
  {
    files: ["**/*.js", "**/*.jsx"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    // The code keeps `eslint-disable` comments for React plugin rules that this config does not
    // load. Inline config is ignored, so those comments are not errors and a comment cannot switch
    // a limit off: the baseline file is the only way past one.
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
    rules: {
      complexity: ["error", 10],
      "max-statements": ["error", 50],
      "max-depth": ["error", 4],
      "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
];
