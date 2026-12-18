import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanBuildLog, formatBytes, formatDuration } from './releaseDetails';
import { toYaml } from './yaml';

test('formatDuration reads like balenaCloud', () => {
  assert.equal(formatDuration('2026-12-17T11:36:45Z', '2026-12-17T11:40:42Z'), '3 minutes, 57 seconds');
  assert.equal(formatDuration('2026-12-17T11:36:45Z', '2026-12-17T11:36:46Z'), '1 second');
  assert.equal(formatDuration('2026-12-17T10:00:00Z', '2026-12-17T11:01:00Z'), '1 hour, 1 minute');
  assert.equal(formatDuration('2026-12-17T11:00:01Z', '2026-12-17T11:00:00Z'), '');
  assert.equal(formatDuration(null, '2026-12-17T11:00:00Z'), '');
});

test('formatBytes uses decimal units', () => {
  assert.equal(formatBytes('411781959'), '412 MB');
  assert.equal(formatBytes(1_500_000_000), '1.5 GB');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(null), '');
});

test('cleanBuildLog drops colour codes', () => {
  assert.equal(cleanBuildLog('\u001b[32m[Success]\u001b[39m done\r\n'), '[Success] done\n');
  assert.equal(cleanBuildLog(undefined), '');
});

test('toYaml writes a compose file like the one that was pushed', () => {
  const composition = {
    version: '2.4',
    volumes: { 'resin-data': {} },
    networks: {},
    services: {
      main: {
        tty: true,
        build: { context: '.' },
        labels: { 'io.resin.features.dbus': '1' },
        volumes: ['resin-data:/data'],
        command: ['npm', 'start'],
        environment: { NOTE: "it's here", EMPTY: '', MULTI: 'a\nb' },
        healthcheck: [{ test: 'true', interval: 5 }],
      },
    },
  };
  assert.equal(
    toYaml(composition),
    [
      "version: '2.4'",
      'volumes:',
      '  resin-data: {}',
      'networks: {}',
      'services:',
      '  main:',
      '    tty: true',
      '    build:',
      '      context: .',
      '    labels:',
      "      io.resin.features.dbus: '1'",
      '    volumes:',
      '      - resin-data:/data',
      '    command:',
      '      - npm',
      '      - start',
      '    environment:',
      "      NOTE: 'it''s here'",
      "      EMPTY: ''",
      '      MULTI: |-',
      '        a',
      '        b',
      '    healthcheck:',
      "      - test: 'true'",
      '        interval: 5',
      '',
    ].join('\n'),
  );
  assert.equal(toYaml('{"a":1}'), 'a: 1\n');
  assert.equal(toYaml('not json'), 'not json');
});
