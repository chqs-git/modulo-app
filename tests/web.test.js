import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWebAddress, readAddress, siteOf } from '../ui/web/address.js';

test('a typed address gets the scheme it leaves out', () => {
  for (const [typed, url] of [
    ['example.com/a?b=c#d', 'https://example.com/a?b=c#d'],
    ['  http://example.com ', 'http://example.com/'],
    ['localhost:3000', 'http://localhost:3000/'],
    ['127.0.0.1:8080/x', 'http://127.0.0.1:8080/x'],
    ['[::1]:5173', 'http://[::1]:5173/'],
    ['localhost.example.com', 'https://localhost.example.com/'],
  ]) assert.equal(readAddress(typed), url);
});

test('words that are no address are searched for', () => {
  const search = 'https://www.google.com/search?q=';
  for (const [typed, words] of [
    ['google', 'google'], ['what is node.js', 'what%20is%20node.js'], ['a&b=c', 'a%26b%3Dc'], ['and/or', 'and%2For'], ['3.14', '3.14'],
    ['mailto:me@example.com', 'mailto%3Ame%40example.com'],
  ]) assert.equal(readAddress(typed), search + words);
});

test('anything but a web address is refused', () => {
  for (const typed of ['', '  ', 'file:///etc/passwd', 'tauri://localhost']) assert.equal(readAddress(typed), null, typed);
  for (const url of ['mailto:a@b.c', 'javascript:alert(1)', 'about:blank', '']) assert.ok(!isWebAddress(url), url);
});

test('a page without a title is named after its site', () => {
  assert.equal(siteOf('http://localhost:3000/a'), 'localhost:3000');
  assert.equal(siteOf(undefined), '');
});
