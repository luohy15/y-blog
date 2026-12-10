import type { LanguageCode } from './language.ts';

export interface BlogPost {
  title: string;
  create_time: string;
  update_time: string;
  url: string;
  tags?: string[];
}

interface Frontmatter {
  created?: string;
  updated?: string;
}

export function applyFrontmatterOverrides(post: BlogPost, frontmatter: Frontmatter | null): BlogPost {
  return {
    ...post,
    create_time: frontmatter?.created || post.create_time,
    update_time: frontmatter?.updated || post.update_time,
    tags: post.tags ?? [],
  };
}

export function getPostContentUrl(post: BlogPost): string {
  return `${post.url}?v=${encodeURIComponent(post.update_time)}`;
}

interface BlogIndexBootstrap {
  lang: LanguageCode;
  promise: Promise<Response>;
}

declare global {
  interface Window {
    __Y_BLOG_INDEX_BOOTSTRAP__?: BlogIndexBootstrap;
  }
}

function consumeIndexBootstrap(requestedLang: LanguageCode): Promise<Response> | null {
  if (typeof window === 'undefined') return null;
  const bootstrap = window.__Y_BLOG_INDEX_BOOTSTRAP__;
  if (!bootstrap || bootstrap.lang !== requestedLang) return null;
  delete window.__Y_BLOG_INDEX_BOOTSTRAP__;
  return bootstrap.promise;
}

export async function getBlogPosts(language?: LanguageCode): Promise<BlogPost[]> {
  try {
    // Construct URL based on language
    const requestedLang: LanguageCode = language || 'en';
    const baseUrl = 'https://cdn.luohy15.com/blog';
    const indexUrl = requestedLang !== 'en'
      ? `${baseUrl}/${requestedLang}/index.jsonl`
      : `${baseUrl}/index.jsonl`;
    const url = `${indexUrl}?v=${Date.now()}`;

    const bootstrapPromise = consumeIndexBootstrap(requestedLang);
    const response = bootstrapPromise
      ? await bootstrapPromise
      : await fetch(url, {
          cache: 'no-store',
          headers: {
            'Accept': 'text/plain; charset=utf-8',
          },
        });

    if (!response.ok) {
      throw new Error('Failed to fetch blog posts');
    }

    const jsonlText = await response.text();
    const posts: BlogPost[] = [];

    // Parse JSONL format (each line is a separate JSON object)
    const lines = jsonlText.trim().split('\n');
    for (const line of lines) {
      if (line.trim()) {
        try {
          const post = JSON.parse(line);
          posts.push(post);
        } catch (error) {
          console.error('Error parsing line:', line, error);
        }
      }
    }

    // Sort posts by creation date (newest first)
    return posts.sort((a, b) => new Date(b.create_time).getTime() - new Date(a.create_time).getTime());
  } catch (error) {
    console.error('Error fetching blog posts:', error);
    return [];
  }
}

function parseFrontmatter(content: string): { frontmatter: Frontmatter | null; content: string } {
  const frontmatterRegex = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);

  if (!match) {
    return { frontmatter: null, content };
  }

  const frontmatterText = match[1];
  const markdownContent = match[2];

  try {
    const frontmatter: Frontmatter = {};

    // Parse YAML-like frontmatter
    const lines = frontmatterText.split('\n');
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine || trimmedLine.startsWith('#')) continue;

      if (trimmedLine.includes(':')) {
        const [key, ...valueParts] = trimmedLine.split(':');
        const value = valueParts.join(':').trim();

        if (key.trim() === 'created' || key.trim() === 'updated') {
          frontmatter[key.trim() as 'created' | 'updated'] = value;
        }
      }
    }

    return { frontmatter, content: markdownContent };
  } catch (error) {
    console.error('Error parsing frontmatter:', error);
    return { frontmatter: null, content };
  }
}

export async function getBlogPost(slug: string, language?: LanguageCode): Promise<{ post: BlogPost; content: string; posts: BlogPost[] } | null> {
  try {
    // Special case for 'about' page - when slug is 'about' or empty
    if (!slug) {
      slug = 'about';
    }

    const posts = await getBlogPosts(language);

    // Find post by matching the filename in the URL with the slug
    const post = posts.find(p => {
      const postSlug = getSlugFromUrl(p.url);
      return postSlug === slug;
    });

    if (!post) {
      return null;
    }

    // Fetch the markdown content
    const response = await fetch(getPostContentUrl(post), {
      headers: {
        'Accept': 'text/plain; charset=utf-8',
      },
    });

    if (!response.ok) {
      throw new Error('Failed to fetch post content');
    }

    const rawContent = await response.text();
    const { frontmatter, content } = parseFrontmatter(rawContent);

    return { post: applyFrontmatterOverrides(post, frontmatter), content, posts };
  } catch (error) {
    console.error('Error fetching blog post:', error);
    return null;
  }
}

export function formatDate(dateString: string, language?: LanguageCode): string {
  const date = new Date(dateString);
  const languageMap: { [key in LanguageCode]?: string } = {
    'zhs': 'zh-Hans',
    'zht': 'zh-Hant',
  };
  const locale = language ? languageMap[language] || language : 'en-US';

  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

export function getSlugFromUrl(url: string): string {
  const urlParts = url.split('/');
  const filename = urlParts[urlParts.length - 1];
  return filename.replace('.md', '');
}

export function getDateSegments(createTime: string): { yyyy: string; mm: string; dd: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(createTime || '');
  if (!m) return null;
  return { yyyy: m[1], mm: m[2], dd: m[3] };
}

export function getPostHistoryUrl(post: BlogPost): string | null {
  const m = /^https?:\/\/[^/]+\/blog\/(.+\.md)$/.exec(post.url);
  if (!m) return null;
  return `https://github.com/luohy15/y-blog-content/commits/main/${m[1]}`;
}

export function getPostHref(post: BlogPost, lang?: LanguageCode): string {
  const slug = getSlugFromUrl(post.url);
  const langPrefix = lang && lang !== 'en' ? `/${lang}` : '';
  const segs = getDateSegments(post.create_time);
  if (!segs) {
    return `${langPrefix}/${slug}`;
  }
  return `${langPrefix}/${segs.yyyy}/${segs.mm}/${segs.dd}/${slug}`;
}
