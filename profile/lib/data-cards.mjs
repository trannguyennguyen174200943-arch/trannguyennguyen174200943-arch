/**
 * The cards driven by public GitHub data and configurable outbound links.
 * Every descriptor contains SVG markup only; the renderer supplies the shell,
 * embedded font, theme, and shared reduced-motion rules.
 */

const number = new Intl.NumberFormat('en-US');
const day = 86_400_000;

function integer(value) {
  const result = Number(value);
  return Number.isFinite(result) ? Math.max(0, Math.round(result)) : 0;
}

function dayCount(value) {
  const count = integer(value);
  return `${count} ${count === 1 ? 'day' : 'days'}`;
}

function shortDate(value, withYear = false) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

function dateRange(start, end) {
  if (!start || !end) return 'No active run';
  const sameYear = String(start).slice(0, 4) === String(end).slice(0, 4);
  return `${shortDate(start, !sameYear)} — ${shortDate(end, true)}`;
}

function clipped(value, maximum) {
  const chars = Array.from(String(value ?? ''));
  return chars.length > maximum ? `${chars.slice(0, maximum - 1).join('')}…` : chars.join('');
}

function linesFor(value, maximum, maxLines = 3) {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (current && current.length + word.length + 1 > maximum) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    return [
      ...lines.slice(0, maxLines - 1).map((line) => clipped(line, maximum)),
      clipped(lines.slice(maxLines - 1).join(' '), maximum),
    ];
  }
  return lines.map((line) => clipped(line, maximum));
}

function languageAllocation(languages, theme) {
  const sorted = (Array.isArray(languages) ? languages : [])
    .map((language) => ({
      name: String(language.name ?? 'Unknown'),
      color: /^#[\da-f]{6}$/i.test(language.color ?? '') ? language.color : null,
      size: Math.max(0, Number(language.size) || 0),
    }))
    .filter((language) => language.size > 0)
    .sort((left, right) => right.size - left.size);
  const entries = sorted.slice(0, 5);
  if (sorted.length > 5) {
    entries.push({
      name: 'Other',
      color: theme.secondary,
      size: sorted.slice(5).reduce((sum, language) => sum + language.size, 0),
    });
  }
  const total = entries.reduce((sum, language) => sum + language.size, 0);
  if (!total) return [];
  for (const [index, language] of entries.entries()) {
    const exact = (language.size / total) * 100;
    language.percent = Math.floor(exact);
    language.remainder = exact - language.percent;
    language.color = [theme.squares[4], theme.squares[3], theme.squares[2], theme.squares[1], theme.secondary, theme.border][index];
  }
  let remaining = 100 - entries.reduce((sum, language) => sum + language.percent, 0);
  const byRemainder = [...entries].sort((left, right) => right.remainder - left.remainder);
  for (let index = 0; remaining > 0; index++, remaining--) {
    byRemainder[index % byRemainder.length].percent++;
  }
  return entries;
}

function getLinks(config) {
  if (Array.isArray(config.links)) return config.links;
  return Object.entries(config.links ?? {}).map(([name, value]) => (
    typeof value === 'string' ? { name, url: value, icon: name } : { name, ...value }
  ));
}

export function buildDataCards(config, data, theme, helpers) {
  const { text, square, icon } = helpers;
  const duration = Math.max(10, Math.min(14, Number(config.animation?.duration) || 12));
  const cards = [];
  const heading = (name, title, width, sample = false) => (
    text(34, 43, name, { size: 13, fill: theme.secondary, weight: 600, extra: 'letter-spacing="2"' })
    + text(34, 84, title, { size: 29, weight: 600 })
    + (sample ? sampleLabel(width) : '')
  );
  const sampleLabel = (width) => (
    `<rect x="${width - 154}" y="23" width="120" height="28" rx="5" fill="${theme.squares[0]}"/>`
    + text(width - 94, 42, 'Sample data', { size: 12, fill: theme.secondary, anchor: 'middle' })
  );
  const add = (descriptor, visible) => {
    cards.push({ ...descriptor, text: visible.filter(Boolean).join(' ') });
  };

  // The three contribution metrics cover the fetched calendar period.
  // Stars and owned repositories are present-day public totals.
  {
    const metrics = [
      ['COMMITS', integer(data.stats?.commits)],
      ['PRS', integer(data.stats?.prs)],
      ['ISSUES', integer(data.stats?.issues)],
      ['STARS', integer(data.stats?.stars)],
      ['REPOS', integer(data.stats?.repos)],
    ];
    const max = Math.max(1, ...metrics.map(([, value]) => value));
    const visible = ['ACTIVITY', 'By the numbers.', ...(data.sample ? ['Sample data'] : [])];
    let body = heading('ACTIVITY', 'By the numbers.', 630, data.sample);
    body += `<style>
      .tower-block { transform-box:fill-box; transform-origin:center; animation:blockDrop ${duration}s ease-in-out infinite backwards; animation-delay:var(--block-delay,0s); }
      @keyframes blockDrop { 0%,2% { opacity:0; transform:translateY(-14px); } 8%,78% { opacity:1; transform:translateY(0); } 87%,100% { opacity:0; transform:translateY(4px); } }
      @media (prefers-reduced-motion:reduce) { .tower-block { animation:none !important; opacity:1; transform:none; } }
    </style>`;
    const cellSize = 16;
    const pitch = 20;
    const floor = 351;
    for (const [index, [name, value]] of metrics.entries()) {
      const x = 62 + index * 108;
      const rows = value === 0 ? 0 : Math.max(1, Math.round((Math.log1p(value) / Math.log1p(max)) * 9));
      for (let row = 0; row < 9; row++) {
        for (let column = 0; column < 3; column++) {
          const y = floor - cellSize - row * pitch;
          body += `<rect x="${x + column * pitch}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" fill="${theme.squares[0]}" opacity=".68"/>`;
          if (row < rows) {
            const delay = index * 0.12 + row * 0.085 + column * 0.025;
            const shade = theme.squares[Math.min(4, 1 + Math.floor((row / Math.max(1, rows)) * 4))];
            body += `<g class="tower-block" style="--block-delay:${delay.toFixed(3)}s">`;
            body += square(x + column * pitch, y, cellSize, shade, delay);
            body += '</g>';
          }
        }
      }
      const valueText = number.format(value);
      body += text(x + 28, floor - rows * pitch - 15, valueText, {
        size: valueText.length > 7 ? 16 : valueText.length > 5 ? 20 : 26,
        weight: 600,
        anchor: 'middle',
      });
      body += text(x + 28, 382, name, {
        size: 13,
        fill: theme.secondary,
        anchor: 'middle',
        extra: 'letter-spacing="1"',
      });
      visible.push(name, valueText);
    }
    const note = 'Year: commits / PRs / issues · Now: stars / repos';
    const scaleNote = 'Block heights use a logarithmic scale';
    body += text(34, 411, note, { size: 12, fill: theme.secondary });
    body += text(34, 431, scaleNote, { size: 11, fill: theme.secondary });
    visible.push(note, scaleNote);
    add({
      id: 'stats',
      width: 630,
      height: 450,
      title: 'GitHub activity',
      description: `${data.sample ? 'Sample data. ' : ''}${metrics.map(([name, value]) => `${number.format(value)} ${name.toLowerCase()}`).join(', ')}. Block heights use a logarithmic scale.`,
      body,
    }, visible);
  }

  {
    const languages = languageAllocation(data.languages, theme);
    const visible = ['LANGUAGES', 'Written in squares.', '1 square = 1% of language bytes', ...(data.sample ? ['Sample data'] : [])];
    let body = heading('LANGUAGES', 'Written in squares.', 630, data.sample);
    const fills = languages.flatMap((language) => Array(language.percent).fill(language));
    for (let index = 0; index < 100; index++) {
      const column = index % 10;
      const row = Math.floor(index / 10);
      body += square(34 + column * 27, 122 + row * 27, 22, fills[index]?.color ?? theme.squares[0], (row + column) * 0.075);
    }
    if (languages.length) {
      for (const [index, language] of languages.entries()) {
        const y = 148 + index * 40;
        body += square(335, y - 13, 12, language.color, index * 0.14);
        const name = clipped(language.name, 17);
        const percent = `${language.percent}%`;
        body += text(359, y, name, { size: 16 });
        body += text(596, y + 18, percent, { size: 13, fill: theme.secondary, anchor: 'end' });
        visible.push(name, percent);
      }
    } else {
      body += text(335, 156, 'No language data', { size: 15, fill: theme.secondary });
      visible.push('No language data');
    }
    body += text(34, 420, '1 square = 1% of language bytes', { size: 13, fill: theme.secondary });
    add({
      id: 'languages',
      width: 630,
      height: 450,
      title: 'Repository languages',
      description: `${data.sample ? 'Sample data. ' : ''}A grid of 100 squares shows public repository language sizes. ${languages.map((language) => `${language.name}: ${language.percent}%`).join(', ')}.`,
      body,
    }, visible);
  }

  {
    const calendar = (Array.isArray(data.calendar) ? data.calendar : [])
      .filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date ?? ''))
      .slice()
      .sort((left, right) => left.date.localeCompare(right.date));
    const firstDate = calendar[0]?.date;
    const lastDate = calendar.at(-1)?.date;
    const firstTime = firstDate ? Date.parse(`${firstDate}T00:00:00Z`) : 0;
    const offset = firstDate ? new Date(firstTime).getUTCDay() : 0;
    const span = calendar.length ? Math.round((Date.parse(`${lastDate}T00:00:00Z`) - firstTime) / day) + 1 : 365;
    const columns = Math.ceil((offset + span) / 7);
    const pitch = Math.min(16, 864 / Math.max(53, columns));
    const size = Math.max(10, pitch - 4);
    const gridX = 65;
    const gridY = 153;
    const longest = data.streaks?.longest ?? { length: 0, start: null, end: null };
    const current = data.streaks?.current ?? { length: 0, start: null, end: null };
    const total = number.format(integer(data.totalContributions));
    const period = firstDate ? `${shortDate(firstDate, true)} — ${shortDate(lastDate, true)}` : 'No contribution calendar available';
    const visible = [
      'THE LONG GAME', 'One day. One square.', period, 'MON', 'WED', 'FRI',
      'Less', 'More', 'Longest streak', 'TOTAL CONTRIBUTIONS', total,
      'CURRENT STREAK', dayCount(current.length), dateRange(current.start, current.end),
      'LONGEST STREAK', dayCount(longest.length), dateRange(longest.start, longest.end),
      ...(data.sample ? ['Sample data'] : []),
    ];
    let body = heading('THE LONG GAME', 'One day. One square.', 1280, data.sample);
    body += text(34, 111, period, { size: 14, fill: theme.secondary });
    body += `<style>
      .streak-highlight { opacity:1; animation:streakTrace ${duration}s ease-in-out infinite backwards; animation-delay:var(--trace-delay,0s); }
      @keyframes streakTrace { 0%,20% { opacity:0; } 25%,77% { opacity:1; } 87%,100% { opacity:0; } }
      @media (prefers-reduced-motion:reduce) { .streak-highlight { animation:none !important; opacity:1; } }
    </style>`;
    for (const [label, row] of [['MON', 1], ['WED', 3], ['FRI', 5]]) {
      body += text(34, gridY + row * pitch + 9, label, { size: 9, fill: theme.secondary });
    }
    const cells = new Map(calendar.map((entry) => [entry.date, entry]));
    const months = new Set();
    let lastMonthColumn = -3;
    let longestIndex = 0;
    for (let index = 0; index < span; index++) {
      const date = firstDate ? new Date(firstTime + index * day) : null;
      const dateKey = date?.toISOString().slice(0, 10);
      const entry = dateKey ? cells.get(dateKey) : null;
      const position = offset + index;
      const column = Math.floor(position / 7);
      const row = position % 7;
      const x = gridX + column * pitch;
      const y = gridY + row * pitch;
      if (date && !months.has(date.toISOString().slice(0, 7))) {
        const monthKey = date.toISOString().slice(0, 7);
        const month = date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
        // A trailing partial week can fit the graph without room for its month label.
        const shortLeadingMonth = index === 0 && date.getUTCDate() > 10;
        if (!shortLeadingMonth && column < columns - 2 && column - lastMonthColumn >= 3) {
          body += text(x, gridY - 13, month, { size: 10, fill: theme.secondary });
          visible.push(month);
          lastMonthColumn = column;
        }
        months.add(monthKey);
      }
      const levelNames = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
      const rawLevel = typeof entry?.level === 'string' ? levelNames[entry.level] : entry?.level;
      const level = Math.max(0, Math.min(4, Math.round(Number(rawLevel) || 0)));
      body += square(x, y, size, theme.squares[level], column * 0.02 + row * 0.035);
      if (dateKey && integer(longest.length) > 0 && longest.start && longest.end && dateKey >= longest.start && dateKey <= longest.end) {
        const traceDelay = longestIndex++ * (1.35 / Math.max(1, integer(longest.length) - 1));
        body += `<rect class="streak-highlight" x="${x}" y="${y}" width="${size}" height="${size}" rx="3" fill="${theme.squares[4]}" fill-opacity=".22" stroke="${theme.squares[4]}" stroke-width="1.5" style="--trace-delay:${traceDelay.toFixed(3)}s"/>`;
      }
    }
    body += text(65, 303, 'Less', { size: 11, fill: theme.secondary });
    for (let index = 0; index < 5; index++) {
      body += square(107 + index * 19, 292, 12, theme.squares[index], index * 0.08);
    }
    body += text(210, 303, 'More', { size: 11, fill: theme.secondary });
    body += `<rect x="298" y="291" width="13" height="13" rx="3" fill="${theme.squares[0]}" stroke="${theme.squares[4]}" stroke-width="1.5"/>`;
    body += text(323, 303, 'Longest streak', { size: 11, fill: theme.secondary });
    body += `<path d="M953 107V328" fill="none" stroke="${theme.border}" stroke-width="1"/>`;
    body += text(984, 122, 'TOTAL CONTRIBUTIONS', { size: 12, fill: theme.secondary, extra: 'letter-spacing="1"' });
    body += text(984, 164, total, { size: total.length > 7 ? 31 : 39, weight: 600 });
    body += text(984, 202, 'CURRENT STREAK', { size: 12, fill: theme.secondary, extra: 'letter-spacing="1"' });
    body += text(984, 233, dayCount(current.length), { size: 25, weight: 600 });
    body += text(984, 253, dateRange(current.start, current.end), { size: 11, fill: theme.secondary });
    body += text(984, 283, 'LONGEST STREAK', { size: 12, fill: theme.secondary, extra: 'letter-spacing="1"' });
    body += text(984, 314, dayCount(longest.length), { size: 25, weight: 600 });
    body += text(984, 334, dateRange(longest.start, longest.end), { size: 11, fill: theme.secondary });
    add({
      id: 'streak',
      width: 1280,
      height: 365,
      title: 'Contribution calendar and streaks',
      description: `${data.sample ? 'Sample data. ' : ''}${period}. ${total} contributions. Current streak: ${dayCount(current.length)}, ${dateRange(current.start, current.end)}. Longest streak: ${dayCount(longest.length)}, ${dateRange(longest.start, longest.end)}. The outlined squares mark the longest streak.`,
      body,
    }, visible);
  }

  {
    let body = text(34, 42, 'SELECTED WORK', { size: 13, fill: theme.secondary, weight: 600, extra: 'letter-spacing="2"' });
    body += text(34, 81, 'Ideas, committed.', { size: 29, weight: 600 });
    for (let index = 0; index < 4; index++) {
      body += square(1150 + index * 23, 47, 15, theme.squares[index + 1], index * 0.1);
    }
    add({
      id: 'projects-heading',
      width: 1280,
      height: 110,
      title: 'Selected projects',
      description: 'Four selected repositories. Each project card links to its repository.',
      body,
    }, ['SELECTED WORK', 'Ideas, committed.']);
  }

  for (let index = 0; index < 4; index++) {
    const project = config.projects?.[index] ?? {};
    const name = String(project.name ?? `Project ${index + 1}`);
    const displayedName = clipped(name, 34);
    const description = linesFor(project.description ?? 'Repository description', 47, 3);
    const language = clipped(project.language ?? 'Language', 30);
    const languageColor = theme.squares[3];
    const tags = (project.tags ?? []).slice(0, 3).map((tag) => clipped(tag, 17));
    const indexLabel = String(index + 1).padStart(2, '0');
    const visible = [displayedName, ...description, language, ...tags, indexLabel];
    let body = icon('git', 34, 32, 25, theme.squares[3]);
    body += text(75, 56, displayedName, { size: name.length > 24 ? 21 : 25, weight: 600 });
    body += text(596, 43, indexLabel, { size: 12, fill: theme.secondary, anchor: 'end' });
    for (const [lineIndex, line] of description.entries()) {
      body += text(34, 104 + lineIndex * 25, line, { size: 18, fill: theme.secondary });
    }
    body += `<path d="M34 184H596" fill="none" stroke="${theme.border}"/>`;
    body += square(34, 206, 10, languageColor, 0.25);
    body += text(56, 216, language, { size: 14 });
    let tagX = 34;
    for (const [tagIndex, tag] of tags.entries()) {
      const tagWidth = tag.length * 7.6 + 22;
      body += `<g class="reveal" style="--delay:${(0.3 + tagIndex * 0.12).toFixed(2)}s">`;
      body += `<rect x="${tagX}" y="239" width="${tagWidth}" height="25" rx="4" fill="${theme.squares[0]}"/>`;
      body += text(tagX + 11, 256, tag, { size: 12, fill: theme.secondary });
      body += '</g>';
      tagX += tagWidth + 9;
    }
    add({
      id: `project-${index + 1}`,
      width: 630,
      height: 290,
      title: name,
      description: `${project.description ?? 'Repository description'}. ${project.language ?? 'Language'}${tags.length ? `. Tags: ${tags.join(', ')}` : ''}.`,
      body,
    }, visible);
  }

  const links = getLinks(config);
  for (let index = 0; index < 4; index++) {
    const link = links[index] ?? { name: ['Instagram', 'GitHub', 'LinkedIn', 'Email'][index] };
    const name = clipped(link.name ?? link.label ?? `Link ${index + 1}`, 16);
    const unconfigured = link.url === null;
    let body = `<g class="flip" style="--delay:${(index * 0.15).toFixed(2)}s"><rect x="24" y="23" width="54" height="54" rx="8" fill="${theme.squares[0]}"/>`;
    body += icon(link.icon ?? link.name ?? 'link', 38, 37, 26, theme.text);
    body += '</g>';
    body += text(95, unconfigured ? 48 : 57, name, { size: name.length > 11 ? 17 : 20, weight: 500 });
    if (unconfigured) {
      body += text(95, 71, 'Not linked yet', { size: 12, fill: theme.secondary });
    } else {
      body += `<path d="M267 40H276V49M276 40L265 51" fill="none" stroke="${theme.secondary}" stroke-width="1.6" stroke-linecap="square"/>`;
    }
    add({
      id: `link-${index + 1}`,
      width: 300,
      height: 100,
      title: name,
      description: unconfigured ? `${name} contact is not configured. Not linked yet.` : `${name} contact link.`,
      body,
    }, [name, ...(unconfigured ? ['Not linked yet'] : [])]);
  }

  return cards;
}
