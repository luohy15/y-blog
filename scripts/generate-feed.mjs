#!/usr/bin/env node
// Generates the Atom 1.0 feed served at /feed.xml from the published blog
// content, using the same index and per-post Markdown the site renders.
// Runs after `vite build` (npm run build) and from the hourly feed workflow.

import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';

const CDN_BASE = 'https://cdn.luohy15.com/blog';
const SITE_ORIGIN = 'https://luohy15.com';
const FEED_URL = `${SITE_ORIGIN}/feed.xml`;
const FEED_ID = 'tag:luohy15.com:blog/feed';

// Site title as in index.html; subtitle is the author's own one-line
// description from the About page.
const FEED_TITLE = 'Huayi Luo';
const FEED_SUBTITLE =
  'Software engineer who likes building AI tools and tinkering with new tech across languages.';
const FEED_LANGUAGE = 'en';

const AUTHOR_NAME = 'Huayi Luo';
const FEED_LIMIT = 20;
const FETCH_CONCURRENCY = 5;

const FETCH_OPTIONS = {
  cache: 'no-store',
  headers: { Accept: 'text/plain; charset=utf-8' },
};

async function fetchText(url) {
  const response = await fetch(url, FETCH_OPTIONS);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function parseIndex(jsonlText) {
  const posts = [];
  for (const line of jsonlText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    posts.push(JSON.parse(trimmed));
  }
  return posts;
}

// Same frontmatter contract as src/lib/blog.ts: only `created` / `updated`
// are read, and they override the index dates.
function parseFrontmatter(content) {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) return { frontmatter: null, content };

  const frontmatter = {};
  for (const line of match[1].split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes(':')) continue;
    const [key, ...valueParts] = trimmed.split(':');
    const keyName = key.trim();
    if (keyName === 'created' || keyName === 'updated') {
      frontmatter[keyName] = valueParts.join(':').trim();
    }
  }

  return { frontmatter, content: match[2] };
}

function getSlugFromUrl(url) {
  const parts = url.split('/');
  return parts[parts.length - 1].replace('.md', '');
}

function getDateSegments(dateString) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateString || '');
  if (!match) return null;
  return { yyyy: match[1], mm: match[2], dd: match[3] };
}

function toRfc3339Date(dateString) {
  const segments = getDateSegments(dateString);
  if (!segments) {
    throw new Error(`Invalid post date: ${JSON.stringify(dateString)}`);
  }
  return `${segments.yyyy}-${segments.mm}-${segments.dd}T00:00:00Z`;
}

function getPostPath(post) {
  const slug = getSlugFromUrl(post.url);
  const segments = getDateSegments(post.create_time);
  if (!segments) return `/${slug}`;
  return `/${segments.yyyy}/${segments.mm}/${segments.dd}/${slug}`;
}

function isAbsoluteUrl(value) {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) || value.startsWith('//');
}

function resolveUrl(value, base) {
  if (value.startsWith('//')) return `https:${value}`;
  return new URL(value, base).href;
}

function removeHeadings(tree, tagName) {
  const stack = [tree];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!Array.isArray(node.children)) continue;
    node.children = node.children.filter((child) => {
      if (child.type === 'element' && child.tagName === tagName) return false;
      stack.push(child);
      return true;
    });
  }
}

function absolutizeUrls(tree, { assetBase, linkBase, fragmentBase }) {
  const stack = [tree];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node.type === 'element') {
      const properties = node.properties ?? (node.properties = {});

      if (node.tagName === 'img' && typeof properties.src === 'string') {
        const src = properties.src;
        if (!isAbsoluteUrl(src)) {
          properties.src = resolveUrl(src, assetBase);
        } else if (src.startsWith('//')) {
          properties.src = `https:${src}`;
        }
        if (!isAbsoluteUrl(properties.src)) {
          throw new Error(`Relative image source left after absolutization: ${src}`);
        }
      }

      if (node.tagName === 'a' && typeof properties.href === 'string') {
        const href = properties.href;
        if (href.startsWith('#')) {
          if (fragmentBase) properties.href = `${fragmentBase}${href}`;
        } else if (!isAbsoluteUrl(href)) {
          properties.href = resolveUrl(href, linkBase);
        } else if (href.startsWith('//')) {
          properties.href = `https:${href}`;
        }
      }
    }

    if (Array.isArray(node.children)) stack.push(...node.children);
  }
}

const markdownProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw);

const htmlProcessor = unified().use(rehypeStringify);

// Renders one post's Markdown source to the HTML that goes inside
// <content type="html">: h1 headings dropped (the title is in <title>),
// relative image sources absolutized against the published Markdown URL,
// links absolutized against the site origin.
export async function renderEntryContent(markdown, { sourceUrl, permalink } = {}) {
  if (!sourceUrl) {
    throw new Error('renderEntryContent requires sourceUrl for its Markdown asset base');
  }

  const tree = await markdownProcessor.run(markdownProcessor.parse(markdown));
  removeHeadings(tree, 'h1');
  absolutizeUrls(tree, {
    assetBase: new URL('.', sourceUrl).href,
    linkBase: `${SITE_ORIGIN}/`,
    fragmentBase: permalink,
  });

  const html = htmlProcessor.stringify(tree).trim();
  if (!html) {
    throw new Error(`Rendered empty content for ${sourceUrl}`);
  }
  return html;
}

function escapeXmlText(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttribute(value) {
  return escapeXmlText(value).replace(/"/g, '&quot;');
}

// Entry titles are inserted as HTML text; keep angle brackets escaped while
// leaving `&` in ordinary prose (`macOS & iOS`) literal, matching the raw
// title string in the preview output.
function escapeHtmlTitle(value) {
  return value.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function buildEntries(posts) {
  const sorted = [...posts].sort((a, b) => {
    if (a.create_time !== b.create_time) return a.create_time < b.create_time ? 1 : -1;
    const slugA = getSlugFromUrl(a.url);
    const slugB = getSlugFromUrl(b.url);
    if (slugA === slugB) return 0;
    return slugA < slugB ? -1 : 1;
  });

  const newest = sorted.slice(0, FEED_LIMIT);

  return mapLimit(newest, FETCH_CONCURRENCY, async (indexPost) => {
    const slug = getSlugFromUrl(indexPost.url);
    const rawContent = await fetchText(indexPost.url);
    const { frontmatter, content } = parseFrontmatter(rawContent);

    const post = {
      ...indexPost,
      create_time: frontmatter?.created || indexPost.create_time,
      update_time: frontmatter?.updated || indexPost.update_time,
    };

    const path = getPostPath(post);
    const permalink = `${SITE_ORIGIN}${path}`;
    const published = toRfc3339Date(post.create_time);
    const updated = toRfc3339Date(post.update_time);

    const html = await renderEntryContent(content, {
      sourceUrl: indexPost.url,
      permalink,
    });

    return {
      slug,
      title: post.title,
      permalink,
      published,
      updated,
      html,
    };
  });
}

function renderFeed(entries, feedUpdated) {
  const entryXml = entries
    .map(
      (entry) => `  <entry>
    <title>${escapeXmlText(entry.title)}</title>
    <link rel="alternate" href="${escapeXmlAttribute(entry.permalink)}"/>
    <id>tag:luohy15.com:blog/${escapeXmlText(entry.slug)}</id>
    <published>${entry.published}</published>
    <updated>${entry.updated}</updated>
    <author>
      <name>${escapeXmlText(AUTHOR_NAME)}</name>
    </author>
    <content type="html">${escapeXmlText(entry.html)}</content>
  </entry>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${FEED_LANGUAGE}">
  <title>${escapeXmlText(FEED_TITLE)}</title>
  <subtitle>${escapeXmlText(FEED_SUBTITLE)}</subtitle>
  <id>${FEED_ID}</id>
  <updated>${feedUpdated}</updated>
  <link rel="self" type="application/atom+xml" href="${FEED_URL}"/>
  <link rel="alternate" type="text/html" href="${SITE_ORIGIN}/"/>
  <author>
    <name>${escapeXmlText(AUTHOR_NAME)}</name>
  </author>
${entryXml}
</feed>
`;
}

const FEED_PREVIEW_STYLES = `
          :root {
            color-scheme: light dark;
            --bg: #ffffff;
            --fg: #1a1a1a;
            --muted: #5f6368;
            --border: #e5e7eb;
            --link: #0b5cad;
            --code-bg: #f5f5f5;
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --bg: #14161a;
              --fg: #e8eaed;
              --muted: #9aa0a6;
              --border: #2c313a;
              --link: #8ab4f8;
              --code-bg: #1f232a;
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 2rem 1rem 4rem;
            background: var(--bg);
            color: var(--fg);
            font: 16px/1.7 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
          }
          .feed {
            max-width: 760px;
            margin: 0 auto;
          }
          .feed-header {
            border-bottom: 1px solid var(--border);
            padding-bottom: 1.5rem;
            margin-bottom: 2rem;
          }
          .feed-title {
            margin: 0 0 0.5rem;
            font-size: 1.9rem;
            line-height: 1.25;
          }
          .feed-title a { color: inherit; text-decoration: none; }
          .feed-subtitle {
            margin: 0 0 1rem;
            color: var(--muted);
          }
          .feed-meta {
            margin: 0;
            font-size: 0.9rem;
            color: var(--muted);
          }
          .feed-meta a { color: var(--link); }
          .entry {
            border-bottom: 1px solid var(--border);
            padding: 1.75rem 0;
          }
          .entry-title {
            margin: 0 0 0.35rem;
            font-size: 1.35rem;
            line-height: 1.3;
          }
          .entry-title a { color: var(--fg); text-decoration: none; }
          .entry-title a:hover { text-decoration: underline; }
          .entry-date {
            display: block;
            margin-bottom: 1rem;
            font-size: 0.9rem;
            color: var(--muted);
          }
          .entry-content img { max-width: 100%; height: auto; }
          .entry-content a { color: var(--link); }
          .entry-content pre {
            overflow-x: auto;
            padding: 1rem;
            background: var(--code-bg);
            border-radius: 6px;
          }
          .entry-content code {
            font: 0.9em/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          }
          .entry-content pre code { font-size: 0.85rem; }
          .entry-content blockquote {
            margin: 1rem 0;
            padding-left: 1rem;
            border-left: 3px solid var(--border);
            color: var(--muted);
          }
          .entry-content table {
            display: block;
            overflow-x: auto;
            border-collapse: collapse;
          }
          .entry-content th,
          .entry-content td {
            padding: 0.4rem 0.6rem;
            border: 1px solid var(--border);
          }
          .entry-content hr {
            border: 0;
            border-top: 1px solid var(--border);
          }`;

function renderFeedPreview(entries, feedUpdated) {
  const entryHtml = entries
    .map(
      (entry) => `<div class="entry">
<h2 class="entry-title"><a href="${escapeXmlAttribute(entry.permalink)}">${escapeHtmlTitle(entry.title)}</a></h2>
<span class="entry-date">${entry.published.slice(0, 10)}</span><div class="entry-content">${entry.html}</div>
</div>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${FEED_LANGUAGE}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeXmlText(FEED_TITLE)} · Feed</title>
<style>${FEED_PREVIEW_STYLES}
        </style>
</head>
<body><div class="feed">
<div class="feed-header">
<h1 class="feed-title"><a href="${SITE_ORIGIN}/">${escapeXmlText(FEED_TITLE)}</a></h1>
<p class="feed-subtitle">${escapeXmlText(FEED_SUBTITLE)}</p>
<p class="feed-meta">
              Updated ${feedUpdated} · <a href="${SITE_ORIGIN}/">Site</a> · <a href="${FEED_URL}">Atom feed</a></p>
</div>
${entryHtml}
</div></body>
</html>
`;
}

export async function generateFeedOutputs() {
  const indexUrl = `${CDN_BASE}/index.jsonl`;
  const posts = parseIndex(await fetchText(indexUrl));
  if (posts.length === 0) {
    throw new Error(`No posts in ${indexUrl}`);
  }

  const entries = await buildEntries(posts);
  const feedUpdated = entries.reduce(
    (latest, entry) => (entry.updated > latest ? entry.updated : latest),
    entries[0].updated,
  );

  return {
    feed: renderFeed(entries, feedUpdated),
    preview: renderFeedPreview(entries, feedUpdated),
  };
}

export async function generateFeed() {
  return (await generateFeedOutputs()).feed;
}

function parseArgs(argv) {
  const options = { out: 'dist/feed.xml' };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--out') {
      const value = argv[++index];
      if (!value) throw new Error('--out requires a path');
      options.out = value;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { feed, preview } = await generateFeedOutputs();
  const outPath = resolve(options.out);
  const previewPath = resolve(
    dirname(options.out),
    `${basename(options.out, extname(options.out))}-preview.html`,
  );
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, feed);
  await writeFile(previewPath, preview);
  const entryCount = (feed.match(/<entry>/g) || []).length;
  console.log(`Wrote ${entryCount} entries to ${outPath} (${Buffer.byteLength(feed)} bytes)`);
  console.log(`Wrote preview to ${previewPath} (${Buffer.byteLength(preview)} bytes)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`generate-feed failed: ${error.message}`);
    process.exit(1);
  });
}
