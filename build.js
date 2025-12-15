const fs = require('fs-extra');
const path = require('path');
const MarkdownIt = require('markdown-it');
const matter = require('gray-matter');
const hljs = require('highlight.js');

const md = new MarkdownIt({
  html: true,
  highlight: function (str, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return '<pre class="hljs"><code>' +
               hljs.highlight(str, { language: lang, ignoreIllegals: true }).value +
               '</code></pre>';
      } catch (__) {}
    }

    return '<pre class="hljs"><code>' + md.utils.escapeHtml(str) + '</code></pre>';
  }
});
const contentDir = path.join(__dirname, 'content');
const distDir = path.join(__dirname, 'dist');
const templatePath = path.join(__dirname, 'template.html');

const template = fs.readFileSync(templatePath, 'utf-8');

function getMarkdownFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);

  files.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);

    if (stat.isDirectory()) {
      getMarkdownFiles(filePath, fileList);
    } else if (path.extname(file) === '.md') {
      fileList.push(filePath);
    }
  });

  return fileList;
}

function parseDateFromFilename(filename) {
  const match = filename.match(/^(\d{4})-(\d{2})-(\d{2})-/);
  if (match) {
    const [, year, month, day] = match;
    return new Date(year, month - 1, day);
  }
  return null;
}

function formatDate(date) {
  const months = ['January', 'February', 'March', 'April', 'May', 'June',
                  'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function generateNav(pages) {
  const navLinks = pages
    .map(page => {
      const linkUrl = page.externalLink || page.url;
      const linkTarget = page.externalLink ? ' target="_blank" rel="noopener noreferrer"' : '';
      const externalIndicator = page.externalLink ? ' ↗' : '';
      return `<li><a href="${linkUrl}"${linkTarget}>${page.navTitle}${externalIndicator}</a></li>`;
    })
    .join('\n');

  return `<nav>
  <ul>
    ${navLinks}
  </ul>
</nav>`;
}

async function build() {
  await fs.emptyDir(distDir);

  const allFiles = getMarkdownFiles(contentDir);

  const blogPosts = [];
  const regularPages = [];

  allFiles.forEach(filePath => {
    const fileContent = fs.readFileSync(filePath, 'utf-8');
    const parsed = matter(fileContent);
    const relativePath = path.relative(contentDir, filePath);
    const isBlogPost = relativePath.startsWith('blog' + path.sep);

    if (isBlogPost) {
      const title = parsed.data.title || parsed.content.match(/^#\s+(.+)$/m)?.[1] || 'Untitled';
      const filename = path.basename(filePath);
      const date = parseDateFromFilename(filename);
      const url = '/' + relativePath.replace(/\.md$/, '.html').replace(/\\/g, '/');
      const labels = parsed.data.labels || [];
      const externalLink = parsed.data.link || null;

      blogPosts.push({
        filePath,
        content: parsed.content,
        frontmatter: parsed.data,
        title,
        date,
        url,
        filename,
        labels,
        externalLink
      });
    } else {
      const title = parsed.data.title || parsed.content.match(/^#\s+(.+)$/m)?.[1] || 'Untitled';
      const topLevel = parsed.data.top_level || false;
      const url = '/' + relativePath.replace(/\.md$/, '.html').replace(/\\/g, '/');
      const isHome = relativePath === 'index.md';
      const externalLink = parsed.data.link || null;

      regularPages.push({
        filePath,
        content: parsed.content,
        frontmatter: parsed.data,
        title,
        topLevel,
        url,
        isHome,
        externalLink
      });
    }
  });

  blogPosts.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return b.date - a.date;
  });

  function getLabelColor(label) {
    const colors = [
      { bg: '#e3f2fd', text: '#1976d2' },
      { bg: '#e8f5e9', text: '#388e3c' },
      { bg: '#fff3e0', text: '#f57c00' },
      { bg: '#f3e5f5', text: '#7b1fa2' },
      { bg: '#fce4ec', text: '#c2185b' },
      { bg: '#e0f2f1', text: '#00796b' },
    ];

    let hash = 0;
    for (let i = 0; i < label.length; i++) {
      hash = label.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % colors.length;
    return colors[index];
  }

  if (blogPosts.length > 0) {
    const writingContent = `<h1>Writing</h1>
<ul class="post-list">
${blogPosts.map(post => {
  const dateStr = post.date ? ` — <span class="post-date">${formatDate(post.date)}</span>` : '';
  let labelsHtml = '';
  if (post.labels && post.labels.length > 0) {
    labelsHtml = post.labels.map(label => {
      const color = getLabelColor(label);
      return `<span class="label-pill" style="background-color: ${color.bg}; color: ${color.text};">${label}</span>`;
    }).join('');
    labelsHtml = ` ${labelsHtml}`;
  }
  const linkUrl = post.externalLink || post.url;
  const linkTarget = post.externalLink ? ' target="_blank" rel="noopener noreferrer"' : '';
  const externalIndicator = post.externalLink ? ' <span class="external-link-indicator">↗</span>' : '';
  return `  <li><a href="${linkUrl}"${linkTarget}>${post.title}</a>${externalIndicator}${dateStr}${labelsHtml}</li>`;
}).join('\n')}
</ul>`;

    regularPages.push({
      content: writingContent,
      title: 'Writing',
      navTitle: 'Writing',
      url: '/writing.html',
      topLevel: true,
      isGenerated: true,
      isHome: false
    });
  }

  const navPages = regularPages
    .filter(page => page.topLevel)
    .map(page => ({
      url: page.url,
      navTitle: page.frontmatter?.nav_title || page.title,
      externalLink: page.externalLink
    }))
    .sort((a, b) => {
      if (a.navTitle === 'Writing') return -1;
      if (b.navTitle === 'Writing') return 1;
      return a.navTitle.localeCompare(b.navTitle);
    });

  const navHtml = generateNav(navPages);

  for (const page of regularPages) {
    let htmlContent;

    if (page.isGenerated) {
      htmlContent = page.content;
    } else {
      htmlContent = md.render(page.content);
    }

    let header, navigation, backButton, pageTitle;

    if (page.isHome) {
      header = `<header>
      <h1>Ayush Pathak</h1>
    </header>`;
      navigation = navHtml;
      backButton = '';
      htmlContent = '';
      pageTitle = 'Ayush Pathak';
    } else {
      header = '';
      navigation = '';
      backButton = '<a href="/" class="back-link">← Home</a>';
      pageTitle = `${page.title} - Ayush Pathak`;
    }

    const html = template
      .replace('{{TITLE}}', pageTitle)
      .replace('{{HEADER}}', header)
      .replace('{{NAVIGATION}}', navigation)
      .replace('{{BACK_BUTTON}}', backButton)
      .replace('{{CONTENT}}', htmlContent);

    const outputPath = page.url === '/writing.html'
      ? path.join(distDir, 'writing.html')
      : path.join(distDir, path.relative(contentDir, page.filePath).replace(/\.md$/, '.html'));

    await fs.ensureDir(path.dirname(outputPath));

    await fs.writeFile(outputPath, html);
    console.log(`Generated: ${path.relative(__dirname, outputPath)}`);
  }

  for (const post of blogPosts) {
    let labelsHtml = '';
    if (post.labels && post.labels.length > 0) {
      const labelItems = post.labels.map(label => `<span class="label">${label}</span>`).join('');
      labelsHtml = `<div class="labels">${labelItems}</div>`;
    }

    const htmlContent = `<div class="blog-post">${labelsHtml}${md.render(post.content)}</div>`;

    const header = '';
    const navigation = '';
    const backButton = '<a href="/" class="back-link">← Home</a>';
    const pageTitle = `${post.title} - Ayush Pathak`;

    const html = template
      .replace('{{TITLE}}', pageTitle)
      .replace('{{HEADER}}', header)
      .replace('{{NAVIGATION}}', navigation)
      .replace('{{BACK_BUTTON}}', backButton)
      .replace('{{CONTENT}}', htmlContent);

    const relativePath = path.relative(contentDir, post.filePath);
    const outputPath = path.join(distDir, relativePath.replace(/\.md$/, '.html'));

    await fs.ensureDir(path.dirname(outputPath));

    await fs.writeFile(outputPath, html);
    console.log(`Generated: ${path.relative(__dirname, outputPath)}`);
  }

  await fs.copy(
    path.join(__dirname, 'styles.css'),
    path.join(distDir, 'styles.css')
  );
  console.log('Copied: styles.css');

  await fs.copy(
    path.join(__dirname, 'node_modules/highlight.js/styles/github.css'),
    path.join(distDir, 'highlight.css')
  );
  console.log('Copied: highlight.css');

  const staticExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp', '.ico',
                            '.woff', '.woff2', '.ttf', '.eot', '.otf',
                            '.pdf', '.txt', '.xml'];
  const excludeDirs = ['node_modules', 'dist', 'content', '.git', '.claude'];

  async function copyStaticFiles(dir, baseDir = __dirname) {
    const files = await fs.readdir(dir);

    for (const file of files) {
      const filePath = path.join(dir, file);
      const stat = await fs.stat(filePath);
      const relativePath = path.relative(baseDir, filePath);

      if (stat.isDirectory()) {
        const dirName = path.basename(filePath);
        if (excludeDirs.includes(dirName)) continue;
        await copyStaticFiles(filePath, baseDir);
      } else {
        const ext = path.extname(file).toLowerCase();
        if (staticExtensions.includes(ext)) {
          const outputPath = path.join(distDir, relativePath);
          await fs.ensureDir(path.dirname(outputPath));
          await fs.copy(filePath, outputPath);
          console.log(`Copied: ${relativePath}`);
        }
      }
    }
  }

  await copyStaticFiles(__dirname);

  console.log(`\nBuild complete! ${regularPages.length} page(s) + ${blogPosts.length} blog post(s) generated.`);
}

build().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
