import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as icons from 'simple-icons';
import sharp from 'sharp';
import subsetFont from 'subset-font';

const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url)));
const data = await readFile(new URL('./data/github.json', import.meta.url), 'utf8')
  .then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
const font = await readFile(new URL('../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', import.meta.url));
const extendedFont = await readFile(new URL('../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-400-normal.woff2', import.meta.url));
const { data: pixels } = await sharp(fileURLToPath(new URL('./avatar.jpg', import.meta.url)))
  .rotate().resize(40, 40, { fit: 'cover' }).removeAlpha().greyscale().raw()
  .toBuffer({ resolveWithObject: true });
const sortedPixels = [...pixels].sort((a, b) => a - b);
const portraitLow = sortedPixels[80];
const portraitHigh = sortedPixels[1519];

const palettes = {
  dark: {
    card: '#140A0B', border: '#432529', text: '#FBF3EC', muted: '#C5A8A4',
    squares: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
    portrait: ['#291315', '#53181D', '#851E29', '#B52B36', '#DF4650', '#FA7679', '#FFC3B8']
  },
  light: {
    card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#725550',
    squares: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
    portrait: ['#F2DFD8', '#EAB9AE', '#DD8B80', '#CB635B', '#AF403C', '#8A2427', '#5F131A']
  }
};
const alphabet = {
  T: '11111/00100/00100/00100/00100/00100/00100',
  O: '01110/10001/10001/10001/10001/10001/01110',
  L: '10000/10000/10000/10000/10000/10000/11111',
  G: '01111/10000/10000/10111/10001/10001/01111',
  A: '01110/10001/10001/11111/10001/10001/10001',
  H: '10001/10001/10001/11111/10001/10001/10001',
  N: '10001/11001/10101/10011/10001/10001/10001'
};
const languageColors = ['#E34650', '#6C8CE5', '#28A383', '#AA75CD', '#BC801F', '#7E7476'];
const activityColors = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const cardPath = new URL('./cards/', import.meta.url);
await mkdir(cardPath, { recursive: true });

const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const count = value => new Intl.NumberFormat('en', { notation: value >= 10000 ? 'compact' : 'standard' }).format(value);
const shorten = (value, max) => {
  const characters = [...(value ?? '')];
  return characters.length > max ? characters.slice(0, max - 1).join('') + '…' : characters.join('');
};
const square = (x, y, size, color, delay) =>
  `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${Math.min(4, size / 4)}" fill="${color}"${delay == null ? '' : ` class="pop" style="--delay:${delay}ms"`}/>`;
const box = (x, y, width, height, fill, border = 'none') =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="14" fill="${fill}" stroke="${border}"/>`;
const icon = (name, x, y, size, fill) => {
  const linkedIn = 'M3 2h18a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M6 10v8h3v-8H6z M7.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3z M11 10v8h3v-4c0-1 .5-1.5 1.4-1.5S17 13 17 14v4h3v-4.8c0-2.1-1.2-3.4-3.2-3.4-1.2 0-2.1.5-2.8 1.2v-1h-3z';
  const path = name === 'siLinkedin' ? linkedIn : icons[name]?.path ?? 'M3 3h18v18H3z M7 7h10v10H7z';
  return `<path d="${path}" transform="translate(${x} ${y}) scale(${size / 24})" fill="${fill}" fill-rule="evenodd"/>`;
};

async function card(slug, title, width, height, draw) {
  const variants = Object.entries(palettes).map(async ([mode, palette]) => {
    const glyphs = new Set();
    const label = (x, y, value, size = 26, color = palette.text, anchor = 'start') => {
      for (const character of String(value)) glyphs.add(character);
      return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}">${escape(value)}</text>`;
    };
    const content = draw(palette, label);
    const subset = await subsetFont(font, [...glyphs].join('') || ' ', { targetFormat: 'woff2' });
    const extendedGlyphs = [...glyphs].filter(character => /[\u0100-\u02ff]/u.test(character));
    const extendedSubset = extendedGlyphs.length
      ? await subsetFont(extendedFont, extendedGlyphs.join(''), { targetFormat: 'woff2' })
      : null;
    const extendedFace = extendedSubset
      ? `@font-face{font-family:CardMono;src:url(data:font/woff2;base64,${extendedSubset.toString('base64')}) format('woff2');unicode-range:U+0100-02FF}`
      : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
<title>${escape(title)}</title>
<style>
@font-face{font-family:CardMono;src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2')}
${extendedFace}
text{font-family:CardMono,monospace}
.pop{transform-box:fill-box;transform-origin:center;animation:build 12s ease-in-out var(--delay,0ms) infinite}
.flip{transform-box:fill-box;transform-origin:center;animation:flip 12s ease-in-out var(--delay,0ms) infinite}
.drop{transform-box:fill-box;transform-origin:center;animation:drop 12s ease-in-out var(--delay,0ms) infinite}
@keyframes build{0%,96%,100%{opacity:0;transform:scale(.35)} 11%,91%{opacity:1;transform:scale(1)}}
@keyframes flip{0%,96%,100%{opacity:0;transform:scaleX(.12)} 11%,91%{opacity:1;transform:scaleX(1)}}
@keyframes drop{0%,96%,100%{opacity:0;transform:translateY(-16px)} 11%,91%{opacity:1;transform:translateY(0)}}
@media(prefers-reduced-motion:reduce){.pop,.flip,.drop{animation:none}}
</style>
${box(.5, .5, width - 1, height - 1, palette.card, palette.border)}
${content}
</svg>
`;
    await writeFile(new URL(`${slug}-${mode}.svg`, cardPath), svg);
  });
  await Promise.all(variants);
}

const heading = (p, t, text) => square(32, 33, 16, p.squares[4]) + t(62, 50, text, 30);
const empty = (p, t, y = 110) => t(32, y, 'GitHub data unavailable', 24, p.muted);
const missing = (p, t, y = 110) => t(32, y, 'No public GitHub organizations', 24, p.muted);

const header = card('header', `${config.name} · ${config.role} · ${config.location}`, 1280, 420, (p, t) => {
  let art = '';
  for (const [i, value] of pixels.entries()) {
    const level = Math.round(6 * Math.max(0, Math.min(1, (portraitHigh - value) / Math.max(1, portraitHigh - portraitLow))));
    const x = 30 + (i % 40) * 9;
    const y = 30 + Math.floor(i / 40) * 9;
    art += square(x, y, 7, p.portrait[level], level ? (i % 40) * 17 + Math.floor(i / 40) * 5 : null);
  }
  const letters = [...config.pixelName.toUpperCase()].map(letter => (alphabet[letter] ?? '11111/00001/00010/00100/00100/00000/00100').split('/'));
  const pitch = Math.min(16, Math.floor(795 / (letters.length * 6)));
  letters.forEach((rows, letter) => rows.forEach((row, y) =>
    [...row + '0'].forEach((on, x) => {
      const column = letter * 6 + x;
      const fill = (column * 11 + y * 13) % 23 < 3 ? p.squares[1] : p.squares[0];
      art += square(427 + column * pitch, 106 + y * pitch, pitch - 3, fill);
      if (on === '1') art += square(427 + column * pitch, 106 + y * pitch, pitch - 3, p.squares[4], column * 19 + y * 8);
    })
  ));
  return art + t(427, 76, `@${config.username}`, 25, p.muted) + t(427, 278, config.name, 41) +
    t(427, 330, config.role, 29) + t(427, 374, config.location, 25, p.muted);
});

const logItems = data?.commits ?? [];
const log = card('commits', 'Recent public project commits', 1280, 115 + Math.max(1, logItems.length) * 78, (p, t) => {
  let body = heading(p, t, '$ git log --graph');
  if (!logItems.length) return body + (data ? t(32, 116, 'No public project commits found', 24, p.muted) : empty(p, t));
  body += `<path d="M45 104V${109 + 78 * (logItems.length - 1)}" stroke="${p.squares[3]}" stroke-width="3" class="pop"/>`;
  return body + logItems.map((commit, i) => {
    const y = 112 + i * 78;
    return `<g class="pop" style="--delay:${i * 110}ms">` +
      square(37, y - 12, 17, p.squares[4]) +
      t(79, y + 3, commit.sha, 24, p.muted) +
      t(210, y + 4, shorten(commit.title, 66), 25) +
      t(79, y + 37, shorten(`${commit.project} · ${commit.branch}`, 62), 21, p.muted) +
      t(1248, y + 37, commit.date.slice(0, 10), 21, p.muted, 'end') + '</g>';
  }).join('');
});

const orgs = data?.organizations ?? [];
const organizations = card('organizations', 'Public GitHub organizations', 1280, 80 + Math.max(1, Math.ceil(orgs.length / 3)) * 74, (p, t) =>
  heading(p, t, 'Organizations') + (orgs.length ? orgs.map((org, i) => {
    const x = 32 + (i % 3) * 409;
    const y = 81 + Math.floor(i / 3) * 74;
    return `<g class="pop" style="--delay:${(i % 9) * 90}ms">` + box(x, y, 394, 55, p.squares[0]) +
      square(x + 15, y + 19, 15, p.squares[3]) + t(x + 42, y + 35, shorten(org.name, 25), 22) + '</g>';
  }).join('') : data ? missing(p, t, 112) : empty(p, t, 112)));

const stack = card('stack', 'Tech stack', 1280, 95 + Math.ceil(config.stack.length / 8) * 116, (p, t) =>
  heading(p, t, 'Tech stack') + config.stack.map(([name, logo], i) => {
    const x = 32 + (i % 8) * 153;
    const y = 74 + Math.floor(i / 8) * 116;
    return `<g class="flip" style="--delay:${i * 90}ms">` + box(x, y, 145, 104, p.squares[0]) +
      icon(logo, x + 54, y + 17, 37, p.squares[4]) +
      t(x + 72, y + 84, name, 16, p.text, 'middle') + '</g>';
  }).join(''));

const stats = card('stats', 'GitHub statistics', 630, 382, (p, t) => {
  let body = heading(p, t, 'GitHub stats') + t(32, 80, 'Commits, PRs and issues · past year', 19, p.muted);
  if (!data) return body + empty(p, t, 142);
  const max = Math.max(1, ...Object.values(data.stats));
  return body + Object.entries(data.stats).map(([label, value], i) => {
    const x = 82 + i * 116;
    const height = value ? Math.max(1, Math.round(9 * Math.log1p(value) / Math.log1p(max))) : 0;
    const blocks = Array.from({ length: 9 }, (_, j) => {
      const y = 299 - j * 20;
      return box(x - 33, y, 66, 16, p.squares[0]) + (j < height
        ? `<g class="drop" style="--delay:${i * 95 + j * 55}ms">${box(x - 33, y, 66, 16, p.squares[j % 4 + 1])}</g>` : '');
    }).join('');
    return blocks + t(x, 291 - height * 20, count(value), 24, p.text, 'middle') +
      t(x, 350, label, 20, p.muted, 'middle');
  }).join('');
});

function languageShares(entries) {
  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (!total) return [];
  const top = entries.slice(0, 5);
  if (entries.length > 5) top.push(['Other', total - top.reduce((sum, [, bytes]) => sum + bytes, 0)]);
  const shares = top.map(([name, bytes], i) => {
    const exact = 100 * bytes / total;
    return { name, percent: Math.floor(exact), fraction: exact % 1, color: languageColors[i] };
  });
  const leftover = 100 - shares.reduce((sum, { percent }) => sum + percent, 0);
  [...shares].sort((a, b) => b.fraction - a.fraction).slice(0, leftover).forEach(share => share.percent++);
  return shares;
}

const languages = card('languages', 'Languages by bytes across public non-fork repositories', 630, 382, (p, t) => {
  let body = heading(p, t, 'Languages') + t(32, 80, 'Public source repositories · by bytes', 19, p.muted);
  if (!data) return body + empty(p, t, 143);
  const shares = languageShares(data.languages);
  if (!shares.length) return body + t(32, 143, 'No language data', 24, p.muted);
  const colors = shares.flatMap(({ percent, color }) => Array(percent).fill(color));
  body += colors.map((color, i) => {
    const x = 32 + (i % 10) * 24;
    const y = 102 + Math.floor(i / 10) * 24;
    return square(x, y, 20, p.squares[0]) + square(x, y, 20, color, i * 10);
  }).join('');
  return body + shares.map(({ name, percent, color }, i) =>
    square(297, 116 + i * 36, 15, color) + t(325, 131 + i * 36, shorten(name, 17), 20) +
    t(600, 131 + i * 36, `${percent}%`, 20, p.muted, 'end')).join('');
});

function streaks(days) {
  let active = [];
  let longest = [];
  let recent = [];
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  for (const day of days) {
    if (!day.contributionCount) {
      active = [];
      continue;
    }
    active.push(day.date);
    if (active.length > longest.length) longest = [...active];
    if (day.date >= yesterday) recent = [...active];
  }
  return { longest, recent };
}

const contribution = card('contributions', 'GitHub contribution calendar and streaks', 1280, 320, (p, t) => {
  let body = heading(p, t, 'Contribution calendar');
  if (!data) return body + empty(p, t);
  const weeks = data.calendar.weeks;
  const { longest, recent } = streaks(weeks.flatMap(week => week.contributionDays));
  const selected = new Map(longest.map((date, index) => [date, index]));
  let lastMonth = '';
  let lastMonthColumn = -4;
  weeks.forEach(({ contributionDays }, column) => {
    const x = 32 + column * 16;
    const month = contributionDays[0]?.date.slice(0, 7);
    if (month && month !== lastMonth) {
      lastMonth = month;
      if (column - lastMonthColumn >= 3 && column < weeks.length - 1) {
        lastMonthColumn = column;
        body += t(x, 102, new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(new Date(month + '-01')), 17, p.muted);
      }
    }
    contributionDays.forEach(day => {
      const y = 116 + new Date(day.date).getUTCDay() * 22;
      const level = Math.max(0, activityColors.indexOf(day.contributionLevel));
      body += square(x, y, 13, p.squares[level]);
      if (selected.has(day.date)) body += square(x, y, 13, p.squares[4], Math.min(1250, selected.get(day.date) * 55));
    });
  });
  const right = 930;
  const range = dates => dates.length ? `${dates.at(0)} → ${dates.at(-1)}` : '';
  return body + t(right, 107, `${count(data.calendar.totalContributions)} contributions`, 24) +
    t(right, 156, `Current streak · ${recent.length}d`, 22) + t(right, 184, range(recent), 19, p.muted) +
    t(right, 229, `Longest streak · ${longest.length}d`, 22) + t(right, 257, range(longest), 19, p.muted) +
    t(32, 295, 'Past year · GitHub profile visibility', 20, p.muted) + p.squares.map((color, i) => square(766 + i * 21, 280, 16, color)).join('');
});

const projects = data?.projects ?? [];
const projectHeading = card('projects', 'Public projects', 1280, 90, (p, t) =>
  heading(p, t, 'Projects') + t(1248, 50, 'Latest commits on default branches', 20, p.muted, 'end'));

const projectCards = projects.map((project, i) => card(`project-${i + 1}`, project.fullName, 630, 282, (p, t) => {
  const row = project.latest;
  const details = [project.language, ...project.tags].filter(Boolean).join(' · ');
  const description = project.description || project.fullName;
  const words = description.split(/\s+/);
  let line = '';
  const lines = [];
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (next.length > 45 && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  lines.push(line);
  if (lines.length > 2) lines[1] = shorten(lines.slice(1).join(' '), 45);
  return heading(p, t, shorten(project.name, 28)) +
    lines.slice(0, 2).map((value, index) => t(32, 93 + index * 29, shorten(value, 45), 20)).join('') +
    (details ? square(32, 148, 13, p.squares[4]) + t(57, 161, shorten(details, 44), 19, p.muted) : '') +
    `<g class="pop" style="--delay:${i * 90}ms">` + box(32, 181, 566, 69, p.squares[0]) +
    (row
      ? t(48, 208, shorten(row.title, 42), 20) + t(48, 235, `${row.sha} · ${row.date.slice(0, 10)}`, 17, p.muted)
      : t(48, 223, 'No commit on default branch', 18, p.muted)) + '</g>';
}));

const linkCards = config.links.map(([name, , logo], i) => card(`link-${i + 1}`, name, 300, 82, (p, t) =>
  `<g class="flip" style="--delay:${i * 95}ms">` +
  icon(logo, 31, 24, 34, p.squares[4]) + t(85, 50, name, 25) + '</g>'));

const footer = card('footer', 'git push origin main — Everything up-to-date', 1280, 124, (p, t) =>
  t(32, 49, '$ git push origin main', 25) +
  Array.from({ length: 26 }, (_, i) =>
    square(32 + i * 24, 76, 18, p.squares[0]) + square(32 + i * 24, 76, 18, p.squares[3], i * 37)
  ).join('') + t(1248, 91, 'Everything up-to-date', 24, p.muted, 'end'));

await Promise.all([header, log, organizations, stack, stats, languages, contribution, projectHeading,
  ...projectCards, ...linkCards, footer]);

const picture = (slug, alt, width = '100%', url) => {
  const base = `./profile/cards/${slug}`;
  const html = `<picture><source media="(prefers-color-scheme: dark)" srcset="${base}-dark.svg"><img src="${base}-light.svg" width="${width}" alt="${escape(alt)}"></picture>`;
  return url ? `<a href="${escape(url)}">${html}</a>` : html;
};
const center = items => `<p align="center">\n  ${items.join('\n  ')}\n</p>`;
const textLink = (label, url) => `<a href="${escape(url)}">${escape(label)}</a>`;
const projectRows = [];
for (let i = 0; i < projects.length; i += 2) {
  projectRows.push(center(projects.slice(i, i + 2).map((project, j) => picture(
    `project-${i + j + 1}`,
    [project.fullName, project.description, project.latest && `Latest commit: ${project.latest.title}`].filter(Boolean).join(' — '),
    '49%', project.url
  ))));
}

const sections = [
  '<!-- Generated by profile/render.mjs. Edit profile/config.json to update profile details. -->',
  center([picture('header', `${config.name} — ${config.role} · ${config.location}`)]),
  center([picture('commits', 'Recent public project commits')]),
  logItems.length && `<details>\n<summary>View commit links</summary>\n<ul>\n${logItems.map(commit =>
    `  <li>${textLink(`${commit.sha} · ${commit.project}`, commit.url)} — ${escape(commit.title)}</li>`).join('\n')}\n</ul>\n</details>`,
  center([picture('organizations', orgs.length ? 'Public GitHub organizations' : data ? 'No public GitHub organizations' : 'GitHub organization data unavailable')]),
  orgs.length && center([orgs.map(org => textLink(org.name, org.url)).join(' · ')]),
  center([picture('stack', config.stack.map(([name]) => name).join(' · '))]),
  center([
    picture('stats', data ? Object.entries(data.stats).map(([key, value]) => `${value} ${key.toLowerCase()}`).join(' · ') : 'GitHub statistics unavailable', '49%'),
    picture('languages', 'Language breakdown by bytes across public source repositories', '49%')
  ]),
  center([picture('contributions', data ? `Past year: ${data.calendar.totalContributions} GitHub contributions` : 'GitHub contribution calendar unavailable')]),
  center([picture('projects', 'Public projects and their latest commits')]),
  ...projectRows,
  !projects.length && (data ? 'No public projects with authored commits.' : 'GitHub project data unavailable.'),
  center(config.links.map(([name, url], i) => picture(`link-${i + 1}`, name, '23%', url))),
  center([picture('footer', 'git push origin main — Everything up-to-date')])
];
await writeFile(new URL('../README.md', import.meta.url), sections.filter(Boolean).join('\n\n') + '\n');

for (const name of await readdir(cardPath)) {
  const match = /^(project|link)-(\d+)-(dark|light)\.svg$/.exec(name);
  if (!match) continue;
  const slots = match[1] === 'project' ? projects.length : config.links.length;
  if (Number(match[2]) > slots) await unlink(new URL(name, cardPath));
}
