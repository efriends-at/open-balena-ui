import assert from 'node:assert/strict';
import test from 'node:test';
import { loadFleetVarRows, newFleetEnvVar } from './fleetVarRows';

const provider = (tables: Record<string, any[]>) => ({
  getList: async (resource: string) => ({ data: tables[resource] ?? [], total: tables[resource]?.length ?? 0 }),
  getMany: async (resource: string, { ids }: any) => ({
    data: (tables[resource] ?? []).filter((row) => ids.includes(row.id)),
  }),
});

test('environment variables of all services and of single ones are one list with unique ids', async () => {
  const rows = await loadFleetVarRows(
    provider({
      'application environment variable': [{ id: 1, application: 4, name: 'LOG', value: 'info' }],
      'service environment variable': [
        { id: 1, service: 9, name: 'LOG', value: 'debug' },
        { id: 2, service: { __id: 10 }, name: 'PORT', value: '80' },
      ],
      'service': [{ 'id': 9, 'service name': 'main' }],
    }),
    { kind: 'env', fleetId: 4 },
  );
  assert.deepEqual(
    rows.map((row) => [row.id, row.name, row['service name'], row.value, row.ref.kind, row.ref.serviceId]),
    [
      ['application environment variable:1', 'LOG', 'All services', 'info', 'env', undefined],
      ['service environment variable:1', 'LOG', 'main', 'debug', 'service', 9],
      ['service environment variable:2', 'PORT', '#10', '80', 'service', 10],
    ],
  );
});

test('tags are named by their key and have no service', async () => {
  const [row] = await loadFleetVarRows(
    provider({ 'application tag': [{ 'id': 3, 'application': 4, 'tag key': 'owner', 'value': 'ops' }] }),
    { kind: 'tag', fleetId: 4 },
  );
  assert.equal(row.name, 'owner');
  assert.equal('service name' in row, false);
  assert.equal(row.ref.resource, 'application tag');
});

test('a new variable of one service names the service instead of the fleet', () => {
  const entered = { application: 4, name: 'LOG', value: 'x' };
  assert.equal(newFleetEnvVar.resource({ ...entered, service: 'all' }), 'application environment variable');
  assert.deepEqual(newFleetEnvVar.transform({ ...entered, service: 'all' }), entered);
  assert.equal(newFleetEnvVar.resource({ ...entered, service: 9 }), 'service environment variable');
  assert.deepEqual(newFleetEnvVar.transform({ ...entered, service: 9 }), { name: 'LOG', value: 'x', service: 9 });
});
