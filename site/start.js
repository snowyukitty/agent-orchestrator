// Before the first paint: with a script the bus is played, without one it is a
// picture. If the page's own script cannot load, the picture stays.
document.documentElement.classList.add('js');
addEventListener('error', event => { if (event.target?.tagName === 'SCRIPT') document.documentElement.classList.remove('js'); }, true);

// The language menus, at the top and at the foot, are plain links and langswitch.js; this keeps the choice.
addEventListener('click', (event) => {
  const link = event.target.closest?.('.lang-menu a[hreflang]');
  if (link) try { localStorage.setItem('agent-orchestrator.lang', link.hreflang.split('-')[0]); } catch { /* the link still works */ }
}, true);

// The bus of the menu comes to the reader, who looks out through it at the other language (crossing.js). Behind its
// windscreen: whoever page.js said is aboard. Read here, before page.js throws the note away.
let aboard; try { aboard = JSON.parse(sessionStorage.getItem('agent-orchestrator.aboard')); } catch { /* then everybody rides */ }
document.addEventListener('langcrossing', ({ detail: { light } }) => {
  light.append(document.getElementById('coming').content.cloneNode(true));
  if (aboard) for (const seat of light.querySelectorAll('[data-rider]')) if (!aboard.includes(seat.dataset.rider)) seat.remove();
});
