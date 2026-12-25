// Before the first paint: with a script the bus is played, without one it is a
// picture. If the page's own script cannot load, the picture stays.
document.documentElement.classList.add('js');
addEventListener('error', event => { if (event.target?.tagName === 'SCRIPT') document.documentElement.classList.remove('js'); }, true);

// The language menus, at the top and at the foot. They are plain links; this closes them and keeps the choice.
const menus = () => document.querySelectorAll('.langs[open]');
addEventListener('click', (event) => {
  for (const menu of menus()) if (!menu.contains(event.target)) menu.open = false;
  const link = event.target.closest?.('.langs a[hreflang]');
  if (link) try { localStorage.setItem('agent-orchestrator.lang', link.hreflang.split('-')[0]); } catch { /* the link still works */ }
});
addEventListener('keydown', (event) => { if (event.key === 'Escape') for (const menu of menus()) { menu.open = false; menu.firstElementChild.focus(); } });
