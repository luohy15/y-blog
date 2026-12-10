import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { generateSlug } from '@/lib/toc';
import { opensInNewTab } from '@/lib/links';
import { ImageGalleryProvider, useGallery } from './Lightbox';

const JsonDisplay = lazy(() => import('./JsonDisplay'));

interface MathPlugins {
  remarkPlugins: NonNullable<Options['remarkPlugins']>;
  rehypePlugins: NonNullable<Options['rehypePlugins']>;
}

let cachedMathPlugins: MathPlugins | null = null;
let mathPluginsPromise: Promise<MathPlugins> | null = null;

function loadMathPlugins(): Promise<MathPlugins> {
  if (cachedMathPlugins) return Promise.resolve(cachedMathPlugins);
  if (!mathPluginsPromise) {
    mathPluginsPromise = import('@/lib/markdown-math')
      .then((mod) => {
        cachedMathPlugins = {
          remarkPlugins: mod.mathRemarkPlugins,
          rehypePlugins: mod.mathRehypePlugins,
        };
        return cachedMathPlugins;
      })
      .catch((error) => {
        mathPluginsPromise = null;
        throw error;
      });
  }
  return mathPluginsPromise;
}

interface MarkdownProps {
  content: string;
  className?: string;
  safe?: boolean;
}

// Hover anchor link rendered inside id'd headings so users can grab a section URL.
function AnchorLink({ id }: { id: string }) {
  return (
    <a
      href={`#${id}`}
      aria-label="Link to this section"
      className="ml-2 text-slate-400 dark:text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity no-underline"
    >
      #
    </a>
  );
}

// Custom components for ReactMarkdown
const markdownComponents: Components = {
  h1: () => {
    return <div></div>
  },
  h2: ({ children }) => {
    const text = children?.toString() || '';
    const id = generateSlug(text);
    return (
      <h2
        id={id}
        className="group scroll-mt-24 text-2xl sm:text-3xl font-bold mt-6 mb-3 text-slate-900 dark:text-slate-100"
      >
        {children}
        <AnchorLink id={id} />
      </h2>
    );
  },
  h3: ({ children }) => {
    const text = children?.toString() || '';
    const id = generateSlug(text);
    return (
      <h3
        id={id}
        className="group scroll-mt-24 text-xl sm:text-2xl font-bold mt-5 mb-2 text-slate-900 dark:text-slate-100"
      >
        {children}
        <AnchorLink id={id} />
      </h3>
    );
  },
  h4: ({ children }) => {
    const text = children?.toString() || '';
    const id = generateSlug(text);
    return (
      <h4
        id={id}
        className="group scroll-mt-24 text-lg sm:text-xl font-bold mt-4 mb-2 text-slate-900 dark:text-slate-100"
      >
        {children}
        <AnchorLink id={id} />
      </h4>
    );
  },
  h5: ({ children }) => (
    <h5 className="text-base sm:text-lg font-bold mt-3 mb-1 text-slate-900 dark:text-slate-100">
      {children}
    </h5>
  ),
  h6: ({ children }) => (
    <h6 className="text-sm sm:text-base font-bold mt-3 mb-1 text-slate-900 dark:text-slate-100">
      {children}
    </h6>
  ),
  p: ({ children }) => (
    <p className="mb-4 leading-relaxed text-slate-700 dark:text-slate-300">
      {children}
    </p>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-6 mb-4 space-y-1">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-6 mb-4 space-y-1">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="text-slate-700 dark:text-slate-300">
      {children}
    </li>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-blue-500 pl-4 py-2 mb-4 bg-slate-50 dark:bg-slate-800/50 rounded-r-md">
      <div className="text-slate-600 dark:text-slate-400 italic">
        {children}
      </div>
    </blockquote>
  ),
  a: ({ href, children, onClick, ...props }) => {
    const newTab = opensInNewTab(href);

    // Handle onclick string conversion
    const handleClick = onClick && typeof onClick === 'string'
      ? () => {
          try {
            // Execute the onclick string as code (for gtag calls etc.)
            eval(onClick as unknown as string);
          } catch (error) {
            console.error('Error executing onclick:', error);
          }
        }
      : onClick;

    return (
      <a
        href={href}
        target={newTab ? '_blank' : undefined}
        rel={newTab ? 'noopener noreferrer' : undefined}
        onClick={handleClick}
        className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 underline decoration-blue-600/30 hover:decoration-blue-600 transition-colors break-words overflow-wrap-anywhere"
        {...props}
      >
        {children}
      </a>
    );
  },
  strong: ({ children }) => (
    <strong className="font-bold text-slate-900 dark:text-slate-100">
      {children}
    </strong>
  ),
  em: ({ children }) => (
    <em className="italic text-slate-700 dark:text-slate-300">
      {children}
    </em>
  ),
  code: ({ children, ...props }) => {
    const content = children?.toString().trim() || '';

    // If it's an empty code block, don't render anything
    if (content.length === 0) {
      return null;
    }

    return (
      <code
        className="bg-slate-50/80 dark:bg-slate-800/30 px-2 py-1 rounded-md text-sm font-mono text-slate-700 dark:text-slate-300"
        {...props}
      >
        {children}
      </code>
    );
  },
  pre: ({ children, ...props }) => (
    <pre
      className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-lg overflow-x-auto mb-4 shadow-sm"
      {...props}
    >
      {children}
    </pre>
  ),
  hr: () => (
    <hr className="my-8 border-t border-slate-200 dark:border-slate-700" />
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto mb-4">
      <table className="min-w-full border-collapse border border-slate-200 dark:border-slate-700">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-slate-200 dark:border-slate-700 px-4 py-2 bg-slate-50 dark:bg-slate-800 font-semibold text-left">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-slate-200 dark:border-slate-700 px-4 py-2">
      {children}
    </td>
  ),
  div: ({ className, ...props }) => {
    // Check if this is a json-display placeholder
    if (className?.includes('json-display-placeholder')) {
      const url = (props as Record<string, unknown>)['data-json-display'] as string;
      if (url) {
        return (
          <Suspense
            fallback={
              <div className="my-6 py-8 text-center text-sm text-muted-foreground">
                Loading...
              </div>
            }
          >
            <JsonDisplay url={url} className="my-6" />
          </Suspense>
        );
      }
    }
    // Regular div
    return <div className={className} {...props} />;
  },
  img: ({ src, alt, className, ...props }) => {
    const { images, open } = useGallery();
    const url = typeof src === 'string' ? src : '';
    const index = url ? images.indexOf(url) : -1;
    const clickable = index >= 0;
    const isFirstImage = index === 0;
    return (
      <img
        src={url || undefined}
        alt={alt}
        loading={isFirstImage ? 'eager' : 'lazy'}
        fetchPriority={isFirstImage ? 'high' : undefined}
        className={`rounded-md max-w-full h-auto my-4 ${clickable ? 'cursor-zoom-in' : ''} ${className ?? ''}`.trim()}
        onClick={clickable ? () => open(index) : undefined}
        {...props}
      />
    );
  },
};

// Extract image URLs from markdown content in document order.
// Covers both `![alt](url)` and raw `<img src="url">` (rehype-raw enabled).
function extractImageUrls(content: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();

  const mdImg = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  const htmlImg = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;

  const push = (url: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  };

  let m: RegExpExecArray | null;
  const hits: { index: number; url: string }[] = [];
  while ((m = mdImg.exec(content)) !== null) {
    hits.push({ index: m.index, url: m[1] });
  }
  while ((m = htmlImg.exec(content)) !== null) {
    hits.push({ index: m.index, url: m[1] || m[2] });
  }
  hits.sort((a, b) => a.index - b.index);
  for (const h of hits) push(h.url);

  return urls;
}

// Function to parse Hugo shortcodes like {{< rawhtml >}} and {{< json-display >}}
function parseShortcodes(content: string): string {
  let processedContent = content;

  // Replace {{< rawhtml >}} shortcodes with the HTML content inside
  const rawhtmlRegex = /\{\{<\s*rawhtml\s*>\}\}([\s\S]*?)\{\{<\s*\/rawhtml\s*>\}\}/g;
  processedContent = processedContent.replace(rawhtmlRegex, (_match, htmlContent) => {
    // Return the HTML content with proper spacing
    return htmlContent.trim();
  });

  // Replace {{< json-display >}}URL{{< /json-display >}} with special HTML element
  const jsonDisplayRegex = /\{\{<\s*json-display\s*>\}\}([\s\S]*?)\{\{<\s*\/json-display\s*>\}\}/g;
  processedContent = processedContent.replace(jsonDisplayRegex, (_match, url) => {
    const cleanUrl = url.trim();
    return `<div data-json-display="${cleanUrl}" class="json-display-placeholder"></div>`;
  });

  return processedContent;
}

export default function Markdown({ content, className = '', safe = false }: MarkdownProps) {
  const processedContent = safe ? content : parseShortcodes(content);
  const hasMath = typeof processedContent === 'string' && processedContent.includes('$$');
  const [mathPlugins, setMathPlugins] = useState<MathPlugins | null>(() => cachedMathPlugins);

  useEffect(() => {
    if (!hasMath || mathPlugins) return;
    let cancelled = false;
    loadMathPlugins()
      .then((loaded) => {
        if (!cancelled) setMathPlugins(loaded);
      })
      .catch((error) => {
        console.error('Failed to load math plugins:', error);
      });
    return () => {
      cancelled = true;
    };
  }, [hasMath, mathPlugins]);

  const images = useMemo(
    () => (typeof processedContent === 'string' ? extractImageUrls(processedContent) : []),
    [processedContent],
  );

  const remarkPlugins = useMemo(
    () => (hasMath && mathPlugins ? [remarkGfm, ...mathPlugins.remarkPlugins] : [remarkGfm]),
    [hasMath, mathPlugins],
  );

  const rehypePlugins = useMemo(() => {
    const base = safe ? [] : [rehypeRaw];
    return hasMath && mathPlugins ? [...base, ...mathPlugins.rehypePlugins] : base;
  }, [safe, hasMath, mathPlugins]);

  // Add error boundary and validation for content
  if (!processedContent || typeof processedContent !== 'string') {
    console.error('Invalid markdown content:', processedContent);
    return <div className="text-red-500">Error: Invalid content</div>;
  }

  return (
    <div className={`prose prose-slate max-w-none ${className}`}>
      <ImageGalleryProvider images={images}>
        <ReactMarkdown
          remarkPlugins={remarkPlugins}
          rehypePlugins={rehypePlugins}
          components={markdownComponents}
        >
          {processedContent}
        </ReactMarkdown>
      </ImageGalleryProvider>
    </div>
  );
}
