/// <reference path="../../hoshi.d.ts" />

// MangaHere: a manga site with server-rendered HTML.
//
// Chapter pages hide their image list inside a Dean Edwards "packer" eval()
// (a lightweight obfuscation). This script unpacks it to get the real URLs.

const base = 'https://www.mangahere.cc';
const fileHeaders = { Referer: `${base}/` };

// ---------------------------------------------------------------------------
// Unpack a packed script
// ---------------------------------------------------------------------------

/** The result of unpacking a packed <script>, or null when it is not packed. */
function unpack(script) {
  var call = /eval\(function\(p,a,c,k,e,d\)\{(.*?)\}\((.*?)\)\)/.exec(script);
  if (!call) return null;
  var args = call[2];
  var tail = /,(\d+),(\d+),'(.*)'\.split\('\|'\),0,\{}$/.exec(args);
  if (!tail) return null;
  var radix = parseInt(tail[1], 10);
  var words = tail[3].split('|');
  var code = args.slice(0, -(tail[0].length));
  if (code.charAt(0) === "'" && code.charAt(code.length - 1) === "'")
    code = code.slice(1, -1);

  /** The identifier that the packer gives to word index i. */
  function ident(i, a) {
    var c = i % a;
    if (i < a) return (c > 35 ? String.fromCharCode(c + 29) : c.toString(36));
    return ident(Math.floor(i / a), a) +
      (c > 35 ? String.fromCharCode(c + 29) : c.toString(36));
  }

  var dict = {};
  for (var i = 1; i < words.length; i++) {
    if (words[i]) dict[ident(i, radix)] = words[i];
  }
  return code.replace(/\b\w+\b/g, function (w) { return dict[w] || w; });
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function entry(item) {
  var link = item.selectOne('a');
  if (!link) return null;
  var href = link.absUrl('href');
  if (!href) return null;
  // Id is the path segment: /manga/ghost_dating_simulation/
  var id = href.split('/manga/')[1] || '';
  id = id.split('/')[0];
  if (!id) return null;
  var cover = item.selectOne('img');
  return {
    id: id,
    type: 'manga',
    title: (link.attr('title') || link.text || id).trim(),
    cover: cover ? cover.absUrl('src') || cover.attr('src') || undefined : undefined,
  };
}

function pageEntries(doc) {
  var items = doc.select('.manga-list-1-list li');
  if (!items.length) items = doc.select('.manga-list-4-list li');
  var entries = [];
  for (var i = 0; i < items.length; i++) {
    var e = entry(items[i]);
    if (e) entries.push(e);
  }
  return entries;
}

function nextPageUrl(doc) {
  // Pager links: the "active" link has class "active", the next one is an <a>
  // with a numeric href.
  var pager = doc.selectOne('.pager-list');
  if (!pager) return null;
  var links = pager.select('a');
  for (var i = 0; i < links.length; i++) {
    var text = links[i].text.trim();
    if (text === '>' || text === '\u203a') {
      var href = links[i].absUrl('href');
      if (href && href.indexOf('javascript:') !== 0) return href;
    }
  }
  // Fallback: find the link whose page number is one more than the active one.
  var active = pager.selectOne('.active');
  var activeNum = active ? parseInt(active.text, 10) : 1;
  for (var j = 0; j < links.length; j++) {
    var num = parseInt(links[j].text, 10);
    if (num === activeNum + 1) return links[j].absUrl('href');
  }
  return null;
}

function latestNextUrl(doc) {
  var pager = doc.selectOne('.pager-list');
  if (!pager) return null;
  var links = pager.select('a');
  for (var i = 0; i < links.length; i++) {
    if (links[i].text.trim() === '>' && links[i].absUrl('href'))
      return links[i].absUrl('href');
  }
  return null;
}

// ---------------------------------------------------------------------------
// Pages — the chapter image list
// ---------------------------------------------------------------------------

/** Finds the <script> element whose text content matches a pattern. */
function findScript(doc, pattern) {
  var scripts = doc.select('script');
  for (var i = 0; i < scripts.length; i++) {
    if (scripts[i].rawText.indexOf(pattern) >= 0) return scripts[i].rawText;
  }
  return null;
}

/** Extracts the bare image URLs from a packed chapter page. */
function extractImages(doc) {
  var pageHtml = findScript(doc, 'newImgs');
  if (pageHtml) {
    // Inline images: the packed array contains full URLs.
    var unpacked = unpack(pageHtml) || '';
    var m = /newImgs\s*=\s*\[([\s\S]*?)\]/.exec(unpacked);
    if (m) {
      var images = [];
      var raw = m[1];
      var re = /'([^']*)'/g;
      var match;
      while ((match = re.exec(raw)) !== null) {
        var url = match[1].replace(/\\'/g, "'");
        // Protocol-relative URLs get the scheme they need.
        if (url.indexOf('//') === 0) url = 'https:' + url;
        images.push(url);
      }
      return images;
    }
  }
  return null;
}

/** Falls back to the AJAX endpoint (chapters with isbarchpater=false). */
async function fetchAjaxImages(doc, chapterId, imageCount) {
  // Extract comicid and chapterid from the page.
  var comicId = '';
  var chapId = '';
  for (var ki = 0; ki < keys.length; ki++) {
    var key = keys[ki];
    var pattern = new RegExp('var ' + key + '\\s*=\\s*(\\d+)');
    var m = pattern.exec(findScript(doc, key) || '');
    if (m) {
      if (key === 'comicid') comicId = m[1];
      else chapId = m[1];
    }
  }
  if (!comicId || !chapId) return null;

  // Fetch the first AJAX response to learn the base path and prefix.
  var keys = ['comicid', 'chapterid'];
  var response = await http.get(base + '/chapterfun.ashx', {
    query: { cid: chapId, page: '1', key: '' },
  });
  var html = response.text;
  // Look for the packed script inside the AJAX response.
  var unpacked = unpack(html) || '';
  var pixMatch = /pix="([^"]+)"/.exec(unpacked);
  var valMatch = /pvalue=\[([^\]]+)\]/.exec(unpacked);
  if (!pixMatch || !valMatch) return null;
  var pix = pixMatch[1];
  // pvalue: ["/u001.jpg","/u002.jpg"] — first is always /u001.jpg
  var first = (/"([^"]+)"/.exec(valMatch[1]) || [])[1];
  if (!first) return null;
  // Prefix: the characters before the digits; e.g. "/u"
  var prefixMatch = /^\/[a-zA-Z]+/.exec(first);
  if (!prefixMatch) return null;
  var prefix = prefixMatch[0].slice(1); // "u"

  // Build all image URLs.
  var images = [];
  for (var i = 1; i <= imageCount; i++) {
    var padded = (i < 10 ? '00' : i < 100 ? '0' : '') + i;
    images.push('https:' + pix + '/' + prefix + padded + '.jpg');
  }
  return images;
}

// ---------------------------------------------------------------------------
// The source
// ---------------------------------------------------------------------------

registerSource({
  browse: async function ({ listing, page }) {
    if (listing === 'popular') {
      // Ranking page. The "totalrank" div has the full leaderboard; it is
      // hidden by default (display:none) but all its HTML is still there.
      var doc = (await http.get(base + '/ranking/')).document();
      var container = doc.selectOne('.container.totalrank.ranking');
      // Fall back to the first ranking list that has items.
      if (!container) container = doc.selectOne('.manga-list-1-list');
      if (!container) container = doc;
      var items = container.select('.manga-list-1-list li');
      if (!items.length) items = doc.select('.manga-list-1-list li');
      var entries = [];
      for (var i = 0; i < items.length; i++) {
        var e = entry(items[i]);
        if (e) entries.push(e);
      }
      return { entries: entries, hasNextPage: false };
    }
    // Latest
    var url = page === 1 ? base + '/latest/' : base + '/latest/' + page + '/';
    var response = await http.get(url);
    var doc = response.document();
    var next = latestNextUrl(doc);
    return { entries: pageEntries(doc), hasNextPage: !!next };
  },

  search: async function ({ query, page }) {
    var response = await http.get(base + '/search', {
      query: { title: query, page: String(page) },
    });
    var doc = response.document();
    var entries = pageEntries(doc);
    // Search results use the same pager as latest.
    var next = latestNextUrl(doc);
    return { entries: entries, hasNextPage: !!next };
  },

  details: async function ({ id }) {
    var doc = (await http.get(base + '/manga/' + id + '/')).document();

    var title = (doc.selectOne('.detail-info-right-title-font') || {}).text;
    var cover = (doc.selectOne('.detail-info-cover-img') || {});
    var statusText = (doc.selectOne('.detail-info-right-title-tip') || {}).text || '';
    var status = statusText.toLowerCase().indexOf('ongoing') >= 0 ? 'ongoing'
      : statusText.toLowerCase().indexOf('completed') >= 0 ? 'completed'
      : 'unknown';

    // Genres: links in the tag list.
    var genres = [];
    var tagList = doc.selectOne('.detail-info-right-tag-list');
    if (tagList) {
      var genreLinks = tagList.select('a');
      for (var i = 0; i < genreLinks.length; i++) {
        var g = genreLinks[i].text.trim();
        if (g) genres.push(g);
      }
    }

    // Author: inside .detail-info-right-say.
    var author = '';
    var say = doc.selectOne('.detail-info-right-say');
    if (say) {
      var authorLink = say.selectOne('a');
      author = authorLink ? authorLink.text.trim() : (
        say.text.replace(/^[^:]+:\s*/, '').trim()
      );
    }

    // Description: .fullcontent, or fall back to truncated .detail-info-right-content.
    var desc = '';
    var full = doc.selectOne('.fullcontent');
    if (full) {
      desc = full.text.trim();
    } else {
      var partial = doc.selectOne('.detail-info-right-content');
      if (partial) {
        desc = partial.text.trim();
        if (desc) desc = desc.replace(/\s*more$/, '');
      }
    }

    // Chapters.
    var units = [];
    var chapterItems = doc.select('.detail-main-list li');
    for (var c = 0; c < chapterItems.length; c++) {
      var item = chapterItems[c];
      var link = item.selectOne('a');
      if (!link) continue;
      var href = link.absUrl('href');
      if (!href) continue;
      var label = (item.selectOne('.title3') || {}).text || link.text.trim();
      if (!label) label = link.attr('title') || '';
      units.push({
        id: href,
        title: label,
        // The shared reader picks up "Ch.030" and "Vol.02 Ch.006" by itself.
      });
    }

    return {
      id: id,
      type: 'manga',
      title: title || id,
      cover: cover.absUrl('src') || cover.attr('src') || undefined,
      description: desc || undefined,
      author: author || undefined,
      genres: genres.length ? genres : undefined,
      status: status,
      webUrl: base + '/manga/' + id + '/',
      units: units,
    };
  },

  pages: async function ({ id }) {
    // id is the chapter URL, e.g. /manga/ghost_dating_simulation/c030/1.html
    var response = await http.get(id);
    var doc = response.document();

    // Find the script with imagecount.
    var icScript = findScript(doc, 'imagecount');
    var imageCount = icScript
      ? parseInt((/var imagecount\s*=\s*(\d+)/.exec(icScript) || [])[1], 10)
      : 0;
    if (!imageCount) {
      throw new Error('Could not find the images of this chapter.');
    }

    // Try inline images first.
    var urls = extractImages(doc);
    // Fall back to AJAX.
    if (!urls || !urls.length) {
      urls = await fetchAjaxImages(doc, id, imageCount);
    }

    if (!urls || !urls.length) {
      throw new Error('Could not find the images of this chapter.');
    }

    var files = [];
    for (var i = 0; i < urls.length; i++) {
      files.push({ url: urls[i], headers: fileHeaders });
    }
    return files;
  },

  locate: function ({ url }) {
    var m = /\/manga\/([\w-]+)(?:\/|$)/.exec(url);
    if (m) return { id: m[1], type: 'manga' };
    return null;
  },
});