import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { FunctionField, ReferenceField, TextField } from 'react-admin';
import { referenceSortPath } from '../ui/ListColumns';

const ref = (props: Record<string, unknown>, child: React.ReactElement) =>
  React.createElement(ReferenceField as any, props, child);

test('referenceSortPath sorts reference columns by the shown field, through nested references', () => {
  assert.equal(
    referenceSortPath(
      ref(
        { source: 'belongs to-application', reference: 'application' },
        React.createElement(TextField, { source: 'app name' }),
      ),
      'release',
    ),
    'belongs to-application/app name',
  );
  assert.equal(
    referenceSortPath(
      ref(
        { source: 'service', reference: 'service' },
        ref(
          { source: 'application', reference: 'application' },
          React.createElement(TextField, { source: 'app name' }),
        ),
      ),
      'service environment variable',
    ),
    'service/application/app name',
  );
  // the list's own record shown through a reference (a link): its field
  assert.equal(
    referenceSortPath(
      ref({ source: 'id', reference: 'device' }, React.createElement(TextField, { source: 'device name' })),
      'device',
    ),
    'device name',
  );
  // a computed child without a field: no path (the column keeps its own sorting)
  assert.equal(
    referenceSortPath(
      ref(
        { source: 'belongs to-application', reference: 'application' },
        React.createElement(FunctionField, { render: () => '' }),
      ),
      'release',
    ),
    undefined,
  );
  assert.equal(referenceSortPath(React.createElement(TextField, { source: 'name' }), 'release'), undefined);
});
