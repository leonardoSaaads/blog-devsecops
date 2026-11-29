import { renderToStaticMarkup } from "react-dom/server";
import { renderMdx } from "../mdx";

describe("rehype-focusable-math", () => {
  it("makes display equations keyboard-focusable and leaves inline math alone", async () => {
    const { Content } = await renderMdx("Inline $$a+b$$ here.\n\n$$\nE = mc^2\n$$\n");
    const html = renderToStaticMarkup(<Content />);
    expect(html).toMatch(/<span class="katex-display" tabindex="0">/);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  });
});
