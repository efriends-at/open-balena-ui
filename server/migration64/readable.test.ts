import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const script = readFileSync(path.join(__dirname, 'device.sh'), 'utf8');
const readable = /^readable\(\) \{\n[^]*?\n\}\n/m.exec(script)![0];
const show = (log: string): string =>
  execFileSync('bash', ['-c', `${readable}\nreadable`], { input: log, encoding: 'utf8' });

const HEADER =
  '  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current\n' +
  '                                 Dload  Upload   Total   Spent    Left  Speed\n';
const meter = (percent: number, received: string, left: string) =>
  `\r ${percent}  194M   ${percent} ${received}    0     0   219k      0  0:15:08  0:02:12  ${left}  215k`;

test('shows the last state of the download as a sentence', () => {
  const nothing = '\r  0     0    0     0    0     0      0      0 --:--:-- --:--:-- --:--:--     0';
  assert.equal(
    show(
      `[migrate64] downloading\n${HEADER}${nothing}${meter(13, '25.8M', '0:12:55')}${meter(14, '28.2M', '0:12:56')}`,
    ),
    '[migrate64] downloading\n[migrate64] downloaded 28.2M of 194M (14 %), 0:12:56 left, 215k/s\n',
  );
  assert.equal(
    show(`${HEADER}${meter(100, ' 194M', '--:--:--')}\n`),
    '[migrate64] downloaded 194M of 194M (100 %), 215k/s\n',
  );
  assert.equal(show(`${HEADER}${nothing}\n`), '');
});

test('leaves the other lines as they are', () => {
  const log = 'image.img.gz: OK\n\n  indented  text\n[migrate64] ERROR: a b c d e f g h i j\n';
  assert.equal(show(log), log);
  assert.equal(show('10 %\r20 %\r\n'), '20 %\n');
});
