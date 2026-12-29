import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Compile the real JSX component with the project's existing build dependency.
globalThis.React = React;
const source = (await readFile(new URL('../src/components/MessageContent.jsx', import.meta.url), 'utf8'))
    .replace('../utils/messageDisplay', new URL('../src/utils/messageDisplay.js', import.meta.url).href);
const { code } = transformSync(source, { loader: 'jsx', format: 'esm' });
const { default: MessageContent } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const render = content => renderToStaticMarkup(React.createElement(MessageContent, { content }));

test('message HTML is displayed as text instead of executable markup', () => {
    const html = render('<img src=x onerror=alert(1)>');
    assert.ok(html.includes('&lt;img'));
    assert.ok(!html.includes('<img'));
});

test('links are safe React elements without remote preview embeds', () => {
    const html = render("See https://example.com/' onclick='alert(1)");
    assert.ok(html.includes('rel="noopener noreferrer"'));
    assert.doesNotMatch(html, /<[^>]+\sonclick=/);
    assert.ok(!html.includes('<iframe'));
    assert.ok(!html.includes('<img'));
    assert.doesNotThrow(() => render('Malformed https://'));
});

test('message renderer masks encrypted text without a key', () => {
    assert.equal(render('E2EE::encoded::ciphertext'), 'Encrypted message');
});
