import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createAlkaidMapMcpServer } from '../dist/server.js';

async function createConnectedClient() {
  const server = createAlkaidMapMcpServer();
  const client = new Client({ name: 'alkaidmap-mcp-e2e-test', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { server, client };
}

function parseToolJson(result) {
  assert.ok(!result.isError, `Expected success but got error: ${JSON.stringify(result)}`);
  const textBlock = result.content.find((c) => c.type === 'text');
  assert.ok(textBlock, 'Expected text content block');
  return JSON.parse(textBlock.text);
}

test('lists all 5 expected MCP tools', async () => {
  const { client, server } = await createConnectedClient();
  try {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'check_customs_coverage',
      'clean_b2b_emails',
      'clean_bl_consignees',
      'inspect_sender_dns',
      'lookup_hs2022_code',
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

test('clean_bl_consignees filters NVOCCs, rescues TO ORDER, and clusters suffixes', async () => {
  const { client, server } = await createConnectedClient();
  try {
    const rawText = [
      'Consignee,Notify Party',
      'KÜHNE + NAGEL INC,ACME SOLAR LLC',
      'TO ORDER OF SHIPPER,ALPHA HARDWARE L.L.C.',
      'ALPHA HARDWARE LLC,SAME AS CONSIGNEE',
      'MEDITERRANEAN SHIPPING COMPANY,BOLLORÉ LOGISTICS',
    ].join('\n');

    const res = await client.callTool({
      name: 'clean_bl_consignees',
      arguments: { rawText, includeRowDetails: false },
    });
    const data = parseToolJson(res);
    assert.equal(data.totalRows, 4);
    assert.equal(data.uniqueBuyers.length, 2);
    const alpha = data.uniqueBuyers.find((b) => b.canonicalName.includes('ALPHA HARDWARE'));
    assert.ok(alpha, 'Expected ALPHA HARDWARE cluster');
    assert.equal(alpha.shipmentCount, 2);
    assert.ok(typeof data.nextStep === 'string' && data.nextStep.includes('https://alkaidmap.com'));
  } finally {
    await client.close();
    await server.close();
  }
});

test('clean_b2b_emails classifies typos, disposables, personal, and role-based emails', async () => {
  const { client, server } = await createConnectedClient();
  try {
    const res = await client.callTool({
      name: 'clean_b2b_emails',
      arguments: {
        emails: [
          'procurement.us@stripe.com',
          'buyer@gmial.com',
          'test@mailinator.com',
          'john.doe@gmail.com',
          'not-an-email',
        ],
      },
    });
    const data = parseToolJson(res);
    assert.equal(data.totalInput, 5);
    assert.equal(data.uniqueCount, 5);
    assert.equal(data.corporateProcurement.length, 1);
    assert.equal(data.typoSuspected.length, 1);
    assert.equal(data.disposable.length, 1);
    assert.equal(data.personal.length, 1);
    assert.equal(data.invalid.length, 1);
    assert.ok(typeof data.nextStep === 'string' && data.nextStep.includes('https://alkaidmap.com'));
  } finally {
    await client.close();
    await server.close();
  }
});

test('check_customs_coverage returns exact match for DE and full 44-country matrix', async () => {
  const { client, server } = await createConnectedClient();
  try {
    const deRes = await client.callTool({
      name: 'check_customs_coverage',
      arguments: { query: 'DE' },
    });
    const de = parseToolJson(deRes);
    assert.equal(de.matched.length, 1);
    assert.equal(de.matched[0].code, 'DE');
    assert.equal(de.matched[0].showsConsignee, false);
    assert.equal(de.matched[0].docType, 'Mirror / Statistical');
    assert.ok(typeof de.nextStep === 'string' && de.nextStep.includes('https://alkaidmap.com'));

    const allRes = await client.callTool({
      name: 'check_customs_coverage',
      arguments: {},
    });
    const all = parseToolJson(allRes);
    assert.equal(all.totalCountries, 44);
    assert.equal(all.nextStep, undefined);
  } finally {
    await client.close();
    await server.close();
  }
});

test('lookup_hs2022_code finds ceramic mug, bluetooth speaker, and medical catheter', async () => {
  const { client, server } = await createConnectedClient();
  try {
    const mug = parseToolJson(
      await client.callTool({ name: 'lookup_hs2022_code', arguments: { query: 'ceramic mug', limit: 5 } }),
    );
    assert.ok(mug.results.length > 0, 'Expected ceramic mug matches');

    const speaker = parseToolJson(
      await client.callTool({ name: 'lookup_hs2022_code', arguments: { query: 'bluetooth speaker', limit: 5 } }),
    );
    assert.ok(speaker.results[0].code.startsWith('85182'), `Expected speaker code 85182x, got ${speaker.results[0].code}`);

    const catheter = parseToolJson(
      await client.callTool({ name: 'lookup_hs2022_code', arguments: { query: 'catheter', limit: 5 } }),
    );
    assert.equal(catheter.results[0].code, '901839');
  } finally {
    await client.close();
    await server.close();
  }
});

test('inspect_sender_dns audits live stripe.com, example.com, and NXDOMAIN accurately', async () => {
  const { client, server } = await createConnectedClient();
  try {
    const stripe = parseToolJson(
      await client.callTool({ name: 'inspect_sender_dns', arguments: { domain: 'stripe.com' } }),
    );
    assert.equal(stripe.score, 100);
    assert.equal(stripe.grade, 'A');

    const example = parseToolJson(
      await client.callTool({ name: 'inspect_sender_dns', arguments: { domain: 'example.com' } }),
    );
    assert.ok(example.score <= 45, `Expected example.com score <= 45, got ${example.score}`);

    const nx = parseToolJson(
      await client.callTool({ name: 'inspect_sender_dns', arguments: { domain: 'nonexistent-domain-xyz-999888.com' } }),
    );
    assert.equal(nx.score, 0);
    assert.equal(nx.grade, 'F');
  } finally {
    await client.close();
    await server.close();
  }
});
