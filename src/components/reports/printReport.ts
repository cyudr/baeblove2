/**
 * Prints one report alone. The app scrolls inside a fixed-height frame, which a printer would cut
 * off after one page, so a copy goes straight on the page and the app is hidden while printing
 * (`#bae-print` in index.css).
 */
export function printReport(node: HTMLElement, opts: { title: string; subtitle: string; fileName: string }): void {
  document.getElementById('bae-print')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'bae-print';
  const heading = document.createElement('h1');
  heading.textContent = opts.title;
  const sub = document.createElement('p');
  sub.textContent = opts.subtitle;
  sheet.append(heading, sub, node.cloneNode(true));
  document.body.append(sheet);

  // Paper is white: print in light colours, then put the theme back.
  const root = document.documentElement;
  const wasDark = root.classList.contains('dark');
  const pageTitle = document.title;
  root.classList.remove('dark');
  root.classList.add('bae-printing');
  document.title = opts.fileName;
  let done = false;
  const restore = () => {
    if (done) return;
    done = true;
    window.removeEventListener('afterprint', restore);
    if (wasDark) root.classList.add('dark');
    root.classList.remove('bae-printing');
    document.title = pageTitle;
    sheet.remove();
  };
  window.addEventListener('afterprint', restore);
  window.print();
  // iPhone returns from print() at once and may not say when it is done; the next tap comes after it.
  window.addEventListener('pointerdown', restore, { once: true });
}
