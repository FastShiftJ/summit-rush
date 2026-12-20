import './ui/style.css';
// Menü sofort anzeigen, schweren Spiel-Code (Three.js, Rapier, PeerJS) nachladen.
import('./game').then(({ Game }) => {
  const game = new Game();
  if (location.search.includes('debug')) (window as any).__sr = game.debug();
  (window as any).__game = game;
}).catch((e) => { document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:20px;color:#f88">Fehler beim Laden: ' + String(e) + '</pre>'); });
