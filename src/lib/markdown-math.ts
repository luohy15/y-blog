import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';
import 'katex/dist/katex.min.css';
import type { Options } from 'react-markdown';

type RemarkPlugins = NonNullable<Options['remarkPlugins']>;
type RehypePlugins = NonNullable<Options['rehypePlugins']>;

// KaTeX ignores \newline at the top level of display math (it only emits a
// MathML hint, so the formula stays on one line). The math posts use \newline
// to stack derivation steps, so wrap each parsed display-math node in aligned,
// where \\ is a real line break. Runs on the hast node, not the raw source, so
// code fences and other $$ literals are left alone. Inline math is untouched.
function rehypeDisplayLineBreaks() {
  return (tree: Root) => {
    visit(tree, 'element', (element: Element) => {
      const classes = element.properties?.className;
      if (!Array.isArray(classes) || !classes.includes('math-display')) return;
      const child = element.children[0];
      if (!child || child.type !== 'text' || !child.value.includes('\\newline')) return;
      child.value = `\\begin{aligned}\n${child.value.replace(/\\newline/g, '\\\\')}\n\\end{aligned}`;
    });
  };
}

export const mathRemarkPlugins: RemarkPlugins = [
  [remarkMath, { singleDollarTextMath: false }],
];

export const mathRehypePlugins: RehypePlugins = [
  rehypeDisplayLineBreaks,
  rehypeKatex,
];
