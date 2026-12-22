<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:atom="http://www.w3.org/2005/Atom"
  exclude-result-prefixes="atom">
  <xsl:output method="html" encoding="utf-8" indent="yes" doctype-system="about:legacy-compat"/>

  <xsl:variable name="feed" select="/atom:feed"/>

  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:value-of select="$feed/atom:title"/> · Feed</title>
        <style>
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
          }
        </style>
      </head>
      <body>
        <div class="feed">
          <div class="feed-header">
            <h1 class="feed-title">
              <a href="{$feed/atom:link[@rel='alternate']/@href}">
                <xsl:value-of select="$feed/atom:title"/>
              </a>
            </h1>
            <xsl:if test="$feed/atom:subtitle">
              <p class="feed-subtitle"><xsl:value-of select="$feed/atom:subtitle"/></p>
            </xsl:if>
            <p class="feed-meta">
              Updated <xsl:value-of select="$feed/atom:updated"/>
              <xsl:text> · </xsl:text>
              <a href="{$feed/atom:link[@rel='alternate']/@href}">Site</a>
              <xsl:text> · </xsl:text>
              <a href="{$feed/atom:link[@rel='self']/@href}">Atom feed</a>
            </p>
          </div>
          <xsl:for-each select="$feed/atom:entry">
            <div class="entry">
              <h2 class="entry-title">
                <a href="{atom:link[@rel='alternate']/@href}">
                  <xsl:value-of select="atom:title"/>
                </a>
              </h2>
              <span class="entry-date">
                <xsl:value-of select="substring(atom:published, 1, 10)"/>
              </span>
              <div class="entry-content">
                <xsl:value-of select="atom:content" disable-output-escaping="yes"/>
              </div>
            </div>
          </xsl:for-each>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
