'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const palette = require('../src/shared/design-palette.ts').designPalette;
const blocks = Object.entries(palette).map(([mode, colors]) => {
  const selector = mode === 'light' ? ':root' : ':root[data-theme="dark"]';
  return selector + ' {\n' + Object.entries(colors).map(([role, value]) => {
    if (!/^[a-z][a-z0-9-]*$/.test(role) || !/^#[a-f0-9]{6}$/i.test(value)) throw Error('Invalid design palette role: ' + role);
    return `  --ds-${role}: ${value};`;
  }).join('\n') + '\n}';
});
fs.writeFileSync(path.join(root, 'static/design-palette.css'), '/* Generated from src/shared/design-palette.ts. */\n' + blocks.join('\n') + '\n');
