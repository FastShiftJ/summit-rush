import { Game } from './game';
const game = new Game();
if (location.search.includes('debug')) (window as any).__sr = game.debug();
(window as any).__game = game;
