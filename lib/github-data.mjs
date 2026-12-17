// GitHub data and a reproducible offline preview. No user secrets or external packages.
const DAY = 86400000;
const iso = n => new Date(n).toISOString().slice(0, 10);

export function sampleData() {
  const end = Date.parse('2026-12-17');
  const days = Array.from({ length: 365 }, (_, i) => ({date: iso(end - (364-i)*DAY), count: i >= 282 && i <= 300 ? (i*7)%12+1 : (i*31+i*i*13)%23 > 13 ? (i*7)%15+1 : 0}));
  return {
    sample: true, days, stats: [628, 31, 12, 46, 18],
    scope: 'Example activity and public repository totals',
    languages: [['TypeScript', 51], ['JavaScript', 23], ['HTML', 10], ['CSS', 7], ['Python', 6], ['Java', 3]],
  };
}

export function streaks(days) {
  let from = 0, len = 0, best = {start: 0, length: 0};
  let yesterday = 0;
  days.forEach((d, i) => {
    if (d.count > 0) {
      if (!len) from = i;
      ++len;
      if (len > best.length) best = {start: from, length: len};
    } else {
      if (i === days.length-1) yesterday = len;
      len = 0;
    }
  });
  return {...best, current: len || yesterday};
}

async function api(path, token, options = {}) {
  const url = `https://api.github.com${path}`;
  const res = await fetch(url, {
    ...options, redirect: 'error', signal: AbortSignal.timeout(25000),
    headers: {Accept: 'application/vnd.github+json', ...(token ? {Authorization: `Bearer ${token}`} : {}), ...options.headers},
  });
  if (!res.ok) throw new Error(`GitHub ${path.split('?')[0]} returned ${res.status}`);
  return res.json();
}

export function parsePublicCalendar(html) {
  const counts = new Map();
  for (const m of html.matchAll(/<tool-tip\b([^>]*)>\s*(No|[\d,]+) contributions?\b[^<]*<\/tool-tip>/gi)) {
    const id = m[1].match(/\bfor="(contribution-day-component-[^"]+)"/)?.[1];
    if (id) counts.set(id, m[2] === 'No' ? 0 : Number(m[2].replaceAll(',', '')));
  }
  const days = [];
  for (const m of html.matchAll(/<td\b([^>]*\bclass="[^"]*\bContributionCalendar-day\b[^"]*"[^>]*)>/g)) {
    const id = m[1].match(/\bid="(contribution-day-component-[^"]+)"/)?.[1];
    const date = m[1].match(/\bdata-date="(\d{4}-\d\d-\d\d)"/)?.[1];
    if (id && date && counts.has(id)) days.push({date, count: counts.get(id)});
  }
  return days;
}

function verifiedDays(rows, earliest, today) {
  const days = rows.filter(d => d.date >= earliest && d.date <= today).sort((a,b) => a.date.localeCompare(b.date));
  if (days.length !== 365 || days.some((d,i) => d.date !== iso(Date.parse(earliest) + i*DAY) || !Number.isSafeInteger(d.count) || d.count < 0)) {
    throw new Error('GitHub did not return a complete 365-day calendar. Existing cards were not replaced.');
  }
  return days;
}

async function publicCalendar(user, earliest, today) {
  // First-party, unauthenticated fallback when GitHub will not expose this field to an installation token.
  const res = await fetch(`https://github.com/users/${user}/contributions`, {
    redirect: 'error', signal: AbortSignal.timeout(25000), headers: {'Accept-Language': 'en-US,en;q=0.9'},
  });
  if (!res.ok) throw new Error(`GitHub public calendar returned ${res.status}`);
  return verifiedDays(parsePublicCalendar(await res.text()), earliest, today);
}

async function calendar(user, token, earliest, today) {
  if (token) {
    try {
      const body = await api('/graphql', token, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          query: 'query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){ contributionCalendar { weeks { contributionDays { date contributionCount } } } } }}',
          variables: {login: user, from: `${earliest}T00:00:00Z`, to: new Date().toISOString()},
        }),
      });
      if (body.errors?.length) throw new Error('The GitHub token could not read the public calendar through GraphQL.');
      return verifiedDays(body.data.user.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays).map(d => ({date:d.date, count:d.contributionCount})), earliest, today);
    } catch (error) {
      console.warn(`${error.message} Trying GitHub's public profile calendar.`);
    }
  }
  return publicCalendar(user, earliest, today);
}

async function allRepos(user, token) {
  const repos = [];
  for (let page = 1;; ++page) {
    const chunk = await api(`/users/${user}/repos?per_page=100&type=owner&sort=full_name&page=${page}`, token);
    repos.push(...chunk.filter(r => r.owner.login.toLowerCase() === user.toLowerCase() && !r.private));
    if (chunk.length < 100) return repos;
  }
}

async function search(type, query, token) {
  const data = await api(`/search/${type}?per_page=1&q=${encodeURIComponent(query)}`, token);
  if (data.incomplete_results || !Number.isSafeInteger(data.total_count)) throw new Error(`GitHub ${type} search returned incomplete data.`);
  return data.total_count;
}

export async function liveData(user, token) {
  if (!/^[A-Za-z0-9-]{1,39}$/.test(user)) throw new Error('Invalid GitHub username');
  const today = iso(Date.now());
  const earliest = iso(Date.parse(today) - 364*DAY);
  const [days, repos, commits, prs, issues] = await Promise.all([
    calendar(user, token, earliest, today), allRepos(user, token),
    search('commits', `author:${user} author-date:${earliest}..${today} is:public`, token),
    search('issues', `author:${user} created:${earliest}..${today} is:pr is:public`, token),
    search('issues', `author:${user} created:${earliest}..${today} is:issue is:public`, token),
  ]);
  const totals = new Map();
  const sourceRepos = repos.filter(r => !r.fork && r.name.toLowerCase() !== user.toLowerCase());
  // Avoid calculating repository language proportions from GitHub's single primary-language field.
  for (let i=0; i<sourceRepos.length; i+=5) {
    const results = await Promise.all(sourceRepos.slice(i,i+5).map(r => api(`/repos/${user}/${encodeURIComponent(r.name)}/languages`, token)));
    for (const group of results) for (const [lang, size] of Object.entries(group)) if (size > 0) totals.set(lang, (totals.get(lang) || 0) + size);
  }
  return {sample:false, days, stats:[commits, prs, issues, repos.reduce((n,r) => n + r.stargazers_count,0), repos.length],
    scope: 'Activity: past year, public search · Stars and repos: public, all time',
    languages: [...totals].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]))};
}

export function percentages(languages) {
  if (!languages.length) return [];
  const list = [...languages.slice(0,5)];
  if (languages.length > 5) list.push(['Other', languages.slice(5).reduce((n,[,w]) => n+w,0)]);
  const total = list.reduce((n,[,w]) => n+w,0);
  if (!total) return [];
  const rows = list.map(([name, weight],i) => ({name, i, raw:100*weight/total, pct:Math.floor(100*weight/total)}));
  const order = [...rows].sort((a,b) => b.raw-b.pct-a.raw+a.pct || a.i-b.i);
  for (let i=100-rows.reduce((n,r)=>n+r.pct,0); i>0; --i) ++order[i-1].pct;
  return rows.filter(r=>r.pct);
}
