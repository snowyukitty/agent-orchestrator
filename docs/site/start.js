// Before the first paint: with a script the bus is played, without one it is a
// picture. If the page's own script cannot load, the picture stays.
document.documentElement.classList.add('js');
addEventListener('error', event => { if (event.target?.tagName === 'SCRIPT') document.documentElement.classList.remove('js'); }, true);
