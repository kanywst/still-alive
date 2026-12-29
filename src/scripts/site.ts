const $ = <T extends Element>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)!;
const all = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)];

// Theme
const page = document.documentElement;
const themeButton = $<HTMLButtonElement>('#theme');
const labelTheme = () => {
  themeButton.textContent = page.dataset.theme === 'light' ? 'Dark mode' : 'Light mode';
};
labelTheme();
themeButton.addEventListener('click', () => {
  page.dataset.theme = page.dataset.theme === 'light' ? 'dark' : 'light';
  labelTheme();
  try {
    localStorage.setItem('still-alive:theme', page.dataset.theme);
  } catch {
    // Storage can be blocked. The choice then lasts for this visit.
  }
});

// Filters: the plots hold the data, the chart follows them.
const form = $<HTMLFormElement>('#filters');
const plots = all<HTMLElement>('.plot');
const bars = all<HTMLElement>('.chart li');
const tally = all<HTMLElement>('.tally li');

function apply() {
  const data = new FormData(form);
  const value = (key: string) => String(data.get(key) ?? '');
  const name = value('name').trim().toLowerCase();
  const owner = value('owner');
  const language = value('language');
  const state = value('state');

  const shown = plots.filter((plot) => {
    const d = plot.dataset;
    const match =
      (!name || d.name!.includes(name)) &&
      (!owner || d.owner === owner) &&
      (!language || d.language === language) &&
      (!state || d.state === state);
    plot.hidden = !match;
    return match;
  });

  for (const section of all<HTMLElement>('.yard section')) {
    let first = true;
    for (const group of section.querySelectorAll<HTMLElement>('.group')) {
      const plot = group.querySelector('.plot:not([hidden])');
      if (!plot) continue;
      // Dates stand above the first repository that is still showing.
      const when = $('.when', group);
      plot.prepend(when);
      if (first) when.prepend($('h2', section));
      first = false;
    }
  }

  const counts = bars.map((li) => ({
    li,
    created: shown.filter((p) => p.dataset.started === li.dataset.year).length,
    ended: shown.filter((p) => p.dataset.ended === li.dataset.year).length,
  }));
  const peak = Math.max(1, ...counts.flatMap((c) => [c.created, c.ended]));
  for (const count of counts) {
    for (const key of ['created', 'ended'] as const) {
      const bar = $<HTMLElement>(`.${key}`, count.li);
      bar.style.setProperty('--h', String(count[key] / peak));
      bar.dataset.n = String(count[key]);
      $('.v', bar).textContent = String(count[key]);
    }
  }

  for (const li of tally) {
    const { created } = counts.find((c) => c.li.dataset.year === li.dataset.year)!;
    li.hidden = !created;
    $('b', li).textContent = String(created);
  }

  $('#count').textContent = `Showing ${shown.length} of ${plots.length}`;
  $<HTMLElement>('#result').hidden = !name && !owner && !language && !state;
  $<HTMLElement>('#empty').hidden = shown.length > 0 || plots.length === 0;
}

// On a narrow screen the chart scrolls. Start at the latest years.
const scroller = $<HTMLElement>('.scroll');
scroller.scrollLeft = scroller.scrollWidth;

form.addEventListener('input', apply);
form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('reset', () => setTimeout(apply));
form.hidden = plots.length === 0;
if (plots.length) {
  apply();
  // Browsers put old form values back after a reload or the back button.
  window.addEventListener('pageshow', apply);
}

// Details. Without JavaScript each plot is a plain link to GitHub.
const dialog = $<HTMLDialogElement>('#detail');

function show(plot: HTMLElement) {
  const link = $<HTMLAnchorElement>('a', plot);
  const grave = plot.dataset.state === 'archived';
  dialog.className = grave ? 'grave' : 'living';
  dialog.style.cssText = plot.style.cssText;
  const picture = $('.face', link).cloneNode(true) as HTMLElement;
  $('.picture', dialog).replaceChildren(picture);
  $('#detail-name', dialog).textContent = $('strong', link).textContent;
  $('.life', dialog).textContent = $('.years', link).textContent!.trim();
  $('.body', dialog).replaceChildren(...$('.more', plot).cloneNode(true).childNodes);
  $<HTMLAnchorElement>('.open', dialog).href = link.href;
  dialog.showModal();
  history.replaceState(null, '', `#${plot.id}`);
}

for (const plot of plots) {
  $('a', plot).addEventListener('click', (event) => {
    const { metaKey, ctrlKey, shiftKey, button } = event as MouseEvent;
    if (metaKey || ctrlKey || shiftKey || button) return;
    event.preventDefault();
    show(plot);
  });
}
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});
dialog.addEventListener('close', () => history.replaceState(null, '', location.pathname + location.search));

// A link such as #owner/name opens that repository.
function open(hash: string) {
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    return;
  }
  const plot = plots.find((p) => p.id === id);
  if (plot && !dialog.open) show(plot);
}
document.addEventListener('click', (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!link) return;
  if (!link.hash.includes('/')) {
    // A year with everything filtered out has nowhere to scroll to, so show it again first.
    const year = document.getElementById(link.hash.slice(1));
    if (year && !year.checkVisibility()) {
      form.reset();
      apply();
    }
    return;
  }
  event.preventDefault();
  open(link.hash);
});
window.addEventListener('hashchange', () => open(location.hash));
open(location.hash);
