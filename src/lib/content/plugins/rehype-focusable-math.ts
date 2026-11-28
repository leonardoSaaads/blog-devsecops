import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";

/**
 * Display equations scroll horizontally when they are wider than the column (always on
 * phones). A scrollable region must be reachable by keyboard (WCAG 2.1.1; axe
 * `scrollable-region-focusable`), so every `.katex-display` gets `tabindex="0"` — the
 * same treatment Shiki gives to code blocks.
 */
export function rehypeFocusableMath() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      const className = node.properties.className;
      const classes = Array.isArray(className) ? className : [];
      if (classes.includes("katex-display")) node.properties.tabIndex = 0;
    });
  };
}
