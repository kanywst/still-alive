const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const all = <T extends Element>(selector: string, root: ParentNode = document) => [
  ...root.querySelectorAll<T>(selector),
];

// Theme
const root = document.documentElement;
const themeButton = $<HTMLButtonElement>('#theme');
const labelTheme = () => {
  themeButton.textContent = root.dataset.theme === 'light' ? 'Dark mode' : 'Light mode';
};
labelTheme();
themeButton.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
  labelTheme();
  try {
    localStorage.setItem('still-alive:theme', root.dataset.theme);
  } catch {
    // Storage can be blocked. The choice then lasts for this visit.
  }
});

// Filters: the cards hold the data, everything else follows them.
const form = $<HTMLFormElement>('#filters');
const cards = all<HTMLElement>('.repo');
const cardById = new Map(cards.map((card) => [card.id, card]));
const marks = all<HTMLElement>('.plots .mark');
const bars = all<HTMLElement>('.chart li');

function apply() {
  const data = new FormData(form);
  const value = (key: string) => String(data.get(key) ?? '');
  const name = value('name').trim().toLowerCase();
  const owner = value('owner');
  const language = value('language');
  const state = value('state');

  const shown = cards.filter((card) => {
    const d = card.dataset;
    const match =
      (!name || d.name!.includes(name)) &&
      (!owner || d.owner === owner) &&
      (!language || d.language === language) &&
      (!state || d.state === state);
    card.hidden = !match;
    return match;
  });

  for (const mark of marks) {
    mark.classList.toggle('off', Boolean(cardById.get(mark.dataset.for!)!.hidden));
  };
  for (const block of all<HTMLElement>('.group, .year-block')) {
    block.hidden = !block.querySelector('.repo:not([hidden])');
  }

  const counts = bars.map((li) => ({
    li,
    started: shown.filter((c) => c.dataset.started === li.dataset.year).length,
    ended: shown.filter((c) => c.dataset.ended === li.dataset.year).length,
  }));
  const peak = Math.max(1, ...counts.flatMap((c) => [c.started, c.ended]));
  for (const count of counts) {
    for (const key of ['started', 'ended'] as const) {
      const bar = count.li.querySelector<HTMLElement>(`.${key}`)!;
      bar.style.setProperty('--h', String(count[key] / peak));
      bar.dataset.n = String(count[key]);
      bar.querySelector('.v')!.textContent = String(count[key]);
    }
  }

  const filtered = shown.length !== cards.length;
  $('#count').textContent = filtered ? `Showing ${shown.length} of ${cards.length}` : '';
  $<HTMLElement>('#clear').hidden = !name && !owner && !language && !state;
  $<HTMLElement>('#empty').hidden = shown.length > 0 || cards.length === 0;
}

// On a narrow screen the chart scrolls. Start at the latest years.
const scroller = $<HTMLElement>('.scroll');
scroller.scrollLeft = scroller.scrollWidth;

form.hidden = cards.length === 0;
form.addEventListener('input', apply);
form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('reset', () => setTimeout(apply));
apply(); // Browsers restore form values on reload.

// Going to a card that a filter hides (a link, or the back button) clears the filters.
// The click listener covers a second click on the link that is already in the address bar.
function reveal(hash: string) {
  const card = cardById.get(decodeURIComponent(hash.slice(1)));
  if (!card?.hidden) return;
  form.reset();
  setTimeout(() => card.scrollIntoView());
}
window.addEventListener('hashchange', () => reveal(location.hash));
document.addEventListener('click', (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (link) reveal(link.hash);
});

// Name on hover
const tip = $<HTMLElement>('#tip');
const [tipName, tipWhen, tipOwner] = [...tip.children] as HTMLElement[];
for (const mark of marks) {
  mark.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    const card = cardById.get(mark.dataset.for!)!;
    tipName!.textContent = card.querySelector('h4')!.textContent;
    tipWhen!.textContent = card.querySelector('.when')!.textContent!.trim();
    tipOwner!.textContent = card.querySelector('.owner')!.textContent;
    tip.hidden = false;
    const box = mark.getBoundingClientRect();
    const left = box.left + box.width / 2 - tip.offsetWidth / 2;
    tip.style.left = `${Math.max(8, Math.min(left, root.clientWidth - tip.offsetWidth - 8))}px`;
    const above = box.top - tip.offsetHeight - 10;
    tip.style.top = `${above < 8 ? box.bottom + 10 : above}px`;
  });
  mark.addEventListener('pointerleave', () => (tip.hidden = true));
}
window.addEventListener('scroll', () => (tip.hidden = true), { passive: true });
