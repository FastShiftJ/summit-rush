import './ui/style.css';
// Menü sofort anzeigen, schweren Spiel-Code (Three.js, Rapier, PeerJS) nachladen.
/** Summit Rush ist nur für PC (Maus + Tastatur): Handys und Tablets bekommen einen Hinweis statt des Spiels. */
function isMobileDevice(): boolean {
  const ua = navigator.userAgent;
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  return !!nav.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile|CriOS|FxiOS/i.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    || (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
}
if (isMobileDevice() && !location.search.includes('forcepc')) {
  document.body.innerHTML = '<div id="pc-only"><div class="card"><div class="ico">🖥️</div><h1>Summit <b>Rush</b></h1>'
    + '<p><b>Dieses Spiel gibt es nur für PC.</b></p>'
    + '<p>Summit Rush braucht Maus und Tastatur sowie einen leistungsstarken Desktop-Browser. Auf Handys und Tablets (iPhone, iPad, Android) läuft es nicht.</p>'
    + '<p><small>Öffne diese Seite auf deinem Windows-, Mac- oder Linux-Computer.<br>Fast-Shift_J Studios</small></p></div></div>';
} else
import('./game').then(({ Game }) => {
  const game = new Game();
  if (location.search.includes('debug')) (window as any).__sr = game.debug();
  (window as any).__game = game;
}).catch((e) => { document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:20px;color:#f88">Fehler beim Laden: ' + String(e) + '</pre>'); });
