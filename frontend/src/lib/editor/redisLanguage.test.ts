import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { REDIS_LANGUAGE_ID, REDIS_COMMANDS, redisLanguage } from './redisLanguage';

function nodeNames(doc: string): string[] {
  const state = EditorState.create({ doc, extensions: [redisLanguage] });
  const tree = ensureSyntaxTree(state, doc.length, 5000) ?? syntaxTree(state);
  const names: string[] = [];
  tree.iterate({
    enter: (node) => {
      names.push(node.name);
    },
  });
  return names;
}

describe('redisLanguage', () => {
  it('exposes the Redis language id and command list', () => {
    expect(REDIS_LANGUAGE_ID).toBe('redis-command');
    expect(REDIS_COMMANDS).toContain('SCAN');
    expect(REDIS_COMMANDS).toContain('HGETALL');
  });

  it('highlights commands case-insensitively', () => {
    expect(nodeNames('GET user:1')).toContain('keyword');
    expect(nodeNames('scan 0 count 100')).toContain('keyword');
  });

  it('highlights numbers and strings', () => {
    expect(nodeNames('EXPIRE session:1 60')).toContain('number');
    expect(nodeNames('SET key "hello world"')).toContain('string');
  });

  it('highlights options and comments', () => {
    expect(nodeNames('ZRANGE board 0 -1 WITHSCORES')).toContain('atom');
    expect(nodeNames('# inspect keys')).toContain('comment');
  });

  it('keeps key names as identifiers', () => {
    expect(nodeNames('TYPE user:42')).toContain('identifier');
  });
});
