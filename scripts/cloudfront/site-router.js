// CloudFront Function (cloudfront-js-2.0 runtime). Runs as viewer-request on
// the default cache behavior (site S3 origin) and all four content cache
// behaviors (`*.md`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`; content S3
// origin, OriginPath `/blog`), and as viewer-response on the default behavior
// only. `/robots.txt` and `/sitemap.xml` carry allowed site extensions (`txt`,
// `xml`) and pass through routeSiteRequest unchanged, like `/llms.txt` does
// through routeContentRequest.
//
// Feed content negotiation (viewer-request): `/feed.xml` is rewritten to the
// static `/feed-preview.html` preview when the RFC 9110 Accept header gives
// `text/html` a quality value strictly greater than every XML feed type
// (`application/atom+xml`, `application/rss+xml`, `application/xml`,
// `text/xml`), and when a `Sec-Fetch-Mode` header, if present, is `navigate`.
// Browser navigations select the HTML preview; readers, `*/*`, ties, zero q,
// curl and missing Accept keep the Atom feed. Only the exact
// `/feed-preview.html` path bypasses the SPA fallback; other unknown `.html`
// paths still map to `/index.html`.
//
// The URI rewrite is part of the CloudFront cache key, so `/feed.xml` (Atom)
// and `/feed-preview.html` (HTML) are cached separately without adding Accept
// to the cache policy. A viewer-response branch adds `Vary: Accept` to both
// feed responses so browsers and downstream caches do not reuse one
// representation for another Accept.
//
// Two independent jobs, split by whether the request is a `.md`/`llms.txt`
// content request or a normal site request:
//
// 1. Site requests (default behavior): the site is an SPA served from S3 --
//    every human route (/, /writing, /zhs/tags/ai-agent, ...) has no matching
//    S3 object and must fall through to /index.html for the client router.
//    Real static assets (.js, .css, images, ...) must be left alone.
// 2. Content requests (`*.md` / `/llms.txt` behavior): canonical and
//    language-prefixed article/about/listing/llms.txt paths map to a content
//    object with no rewriting needed. Three forms don't: home (`/index.md`,
//    `/<lang>.md`, `/<lang>/index.md` -> about), dated
//    (`/[lang/]yyyy/mm/dd/<slug>.md` -> `/[lang/]<slug>.md`, date not
//    validated), and the two retired tag names (301 to the canonical tag).
//    Everything else -- including a literal `/.md` or `/<route>/.md`, which
//    matches none of these rules -- passes through unchanged and 404s at the
//    origin; there are no CustomErrorResponses left to turn that into a 200.
//
// LANGUAGES mirrors src/lib/language.ts's non-default language codes;
// RETIRED_TAGS mirrors src/lib/tags.ts's retired-tag mapping. CloudFront
// Functions cannot import site modules at runtime, so
// tests/site-router.test.ts asserts these stay in sync.
var LANGUAGES = ['ja', 'zhs', 'zht'];
var RETIRED_TAGS = { 'y-agent': 'ai-agent', 'ai-coding': 'ai-agent' };

var SITE_ALLOWED_EXTENSIONS = [
    'txt', 'js', 'css', 'png', 'svg', 'ico', 'jpg', 'jpeg', 'gif',
    'webp', 'json', 'xml', 'woff', 'woff2', 'map', 'pdf',
];

function isContentRequest(uri) {
    return /\.md$/i.test(uri) || uri === '/llms.txt';
}

function splitLangPrefix(segments) {
    if (segments.length > 0 && LANGUAGES.indexOf(segments[0]) !== -1) {
        return { lang: segments[0], rest: segments.slice(1) };
    }
    return { lang: null, rest: segments };
}

function withLang(lang, path) {
    return lang ? '/' + lang + path : path;
}

function routeContentRequest(request) {
    var uri = request.uri;

    // Bare `/<lang>.md` home-form shorthand (no slash after the language).
    var bareLangMatch = /^\/([a-z]{2,3})\.md$/.exec(uri);
    if (bareLangMatch && LANGUAGES.indexOf(bareLangMatch[1]) !== -1) {
        request.uri = '/' + bareLangMatch[1] + '/about.md';
        return request;
    }

    var segments = uri.split('/').filter(function (s) { return s.length > 0; });
    var split = splitLangPrefix(segments);
    var lang = split.lang;
    var rest = split.rest;

    // Home forms: `/index.md`, `/<lang>/index.md` -> about.
    if (rest.length === 1 && rest[0] === 'index.md') {
        request.uri = withLang(lang, '/about.md');
        return request;
    }

    // Dated forms: `/[lang/]yyyy/mm/dd/<slug>.md` -> `/[lang/]<slug>.md`.
    if (
        rest.length === 4 &&
        /^\d{4}$/.test(rest[0]) &&
        /^\d{2}$/.test(rest[1]) &&
        /^\d{2}$/.test(rest[2]) &&
        /\.md$/i.test(rest[3])
    ) {
        request.uri = withLang(lang, '/' + rest[3]);
        return request;
    }

    // Retired tags: `/[lang/]tags/(y-agent|ai-coding).md` -> 301 to the
    // canonical tag's listing.
    if (rest.length === 2 && rest[0] === 'tags' && /\.md$/i.test(rest[1])) {
        var tagName = rest[1].slice(0, -3);
        var canonicalTag = RETIRED_TAGS[tagName];
        if (canonicalTag) {
            return {
                statusCode: 301,
                statusDescription: 'Moved Permanently',
                headers: {
                    location: { value: withLang(lang, '/tags/' + canonicalTag + '.md') },
                },
            };
        }
    }

    // Everything else (canonical article/about, writing, tags, tag listing,
    // llms.txt, legacy slug/tag redirect objects, an unmatched `.md`) passes
    // through unchanged.
    return request;
}

function headerValue(headers, name) {
    if (!headers) {
        return null;
    }
    var target = name.toLowerCase();
    for (var key in headers) {
        if (key.toLowerCase() === target && headers[key] && headers[key].value) {
            return headers[key].value;
        }
    }
    return null;
}

function parseAccept(value) {
    var ranges = [];
    var parts = value.split(',');
    var i;
    for (i = 0; i < parts.length; i++) {
        var params = parts[i].split(';');
        var range = params[0].trim().toLowerCase();
        if (!range) {
            continue;
        }
        var q = 1;
        var j;
        for (j = 1; j < params.length; j++) {
            var param = params[j].trim();
            var equal = param.indexOf('=');
            if (equal === -1) {
                continue;
            }
            if (param.substring(0, equal).trim().toLowerCase() === 'q') {
                var parsed = parseFloat(param.substring(equal + 1).trim());
                if (isNaN(parsed)) {
                    q = 0;
                } else {
                    q = Math.min(1, Math.max(0, parsed));
                }
            }
        }
        ranges.push({ range: range, q: q });
    }
    return ranges;
}

function matchSpecificity(range, target) {
    if (range === '*/*') {
        return 0;
    }
    var rangeSlash = range.indexOf('/');
    var targetSlash = target.indexOf('/');
    if (rangeSlash === -1 || targetSlash === -1) {
        return -1;
    }
    var rangeType = range.substring(0, rangeSlash);
    var rangeSubtype = range.substring(rangeSlash + 1);
    var targetType = target.substring(0, targetSlash);
    var targetSubtype = target.substring(targetSlash + 1);
    if (rangeType !== targetType) {
        return -1;
    }
    if (rangeSubtype === '*') {
        return 1;
    }
    return rangeSubtype === targetSubtype ? 2 : -1;
}

function qualityFor(ranges, target) {
    var bestSpecificity = -1;
    var bestQ = 0;
    var i;
    for (i = 0; i < ranges.length; i++) {
        var specificity = matchSpecificity(ranges[i].range, target);
        if (specificity > bestSpecificity) {
            bestSpecificity = specificity;
            bestQ = ranges[i].q;
        } else if (specificity === bestSpecificity && specificity >= 0 && ranges[i].q > bestQ) {
            bestQ = ranges[i].q;
        }
    }
    return bestSpecificity >= 0 ? bestQ : 0;
}

function wantsFeedPreview(headers) {
    var accept = headerValue(headers, 'accept');
    if (!accept) {
        return false;
    }
    var fetchMode = headerValue(headers, 'sec-fetch-mode');
    if (fetchMode && fetchMode.toLowerCase() !== 'navigate') {
        return false;
    }
    var ranges = parseAccept(accept);
    var htmlQ = qualityFor(ranges, 'text/html');
    var xmlQ = Math.max(
        qualityFor(ranges, 'application/atom+xml'),
        qualityFor(ranges, 'application/rss+xml'),
        qualityFor(ranges, 'application/xml'),
        qualityFor(ranges, 'text/xml')
    );
    return htmlQ > xmlQ;
}

function routeSiteRequest(request) {
    var uri = request.uri;
    if (uri === '/feed-preview.html') {
        return request;
    }
    var lastSegment = uri.substring(uri.lastIndexOf('/') + 1);
    var dotIndex = lastSegment.lastIndexOf('.');

    if (dotIndex >= 0) {
        var extension = lastSegment.substring(dotIndex + 1).toLowerCase();
        if (SITE_ALLOWED_EXTENSIONS.indexOf(extension) !== -1) {
            return request;
        }
    }

    request.uri = '/index.html';
    return request;
}

function addAcceptVary(request, response) {
    if (request.uri === '/feed.xml' || request.uri === '/feed-preview.html') {
        if (!response.headers) {
            response.headers = {};
        }
        response.headers.vary = { value: 'Accept' };
    }
    return response;
}

function handler(event) {
    var request = event.request;
    if (event.response) {
        return addAcceptVary(request, event.response);
    }
    if (isContentRequest(request.uri)) {
        return routeContentRequest(request);
    }
    if (request.uri === '/feed.xml' && wantsFeedPreview(request.headers)) {
        request.uri = '/feed-preview.html';
        return request;
    }
    return routeSiteRequest(request);
}
