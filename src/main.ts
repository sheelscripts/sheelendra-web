import { App } from './App.js';

const mountNode = document.getElementById('app');

if (mountNode) {
  const app = new App();
  app.renderInto(mountNode);
}
