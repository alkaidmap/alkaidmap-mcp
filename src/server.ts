import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { cleanBlTextBatch } from './engines/blCleaner.js';
import { inspectDomainDns } from './engines/dnsInspector.js';
import { cleanEmailBatch } from './engines/emailClassifier.js';
import { CUSTOMS_COUNTRIES, checkCustomsCountryCoverage } from './engines/customsData.js';
import { searchHsDataset, type HsDataset } from './engines/hsSearchEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedHsDataset: HsDataset | null = null;

function loadHsDataset(): HsDataset {
  if (cachedHsDataset) return cachedHsDataset;
  const dataPath = path.resolve(__dirname, '../data/hs2022.json');
  const raw = readFileSync(dataPath, 'utf-8');
  cachedHsDataset = JSON.parse(raw) as HsDataset;
  return cachedHsDataset;
}

function asJsonContent(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

/**
 * 创建 Alkaid-Map 开源 B2B 外贸基础设施 MCP Server 实例（5 个零付费 API 原子工具）
 */
export function createAlkaidMapMcpServer(): McpServer {
  const server = new McpServer({
    name: 'alkaidmap-mcp',
    version: '1.0.2',
  });

  // 1. 提单货代 & TO ORDER 清洗 + 跨后缀实体去重聚类
  server.registerTool(
    'clean_bl_consignees',
    {
      title: 'Clean Bill of Lading Consignees & Filter NVOCC Forwarders',
      description:
        'Locally cleans raw Bill of Lading (B/L) Consignee and Notify Party lists. ' +
        'Filters 150+ global NVOCC freight forwarders, ocean carriers, customs brokers, and banks ' +
        '(including diacritics/multilingual names), rescues real buyers from "TO ORDER" rows via Notify Party, ' +
        'splits C/O / ATTN / slash noise, and clusters duplicate corporate suffixes (LLC, L.L.C., INC., LTD.) ' +
        'into deduplicated uniqueBuyers. Offline rule-based pre-cleaner only; does not query live shipments or enrich contacts. ' +
        'For live 44-country B/L penetration and verified decision-maker contacts, see https://alkaidmap.com.',
      inputSchema: {
        rawText: z
          .string()
          .min(1, 'rawText must not be empty')
          .describe(
            'Raw CSV, TSV, pipe-separated, or newline-separated B/L rows. Supports 1 column (Consignee) or 2+ columns (Consignee, Notify Party).',
          ),
        maxRows: z
          .number()
          .int()
          .min(1)
          .max(5000)
          .optional()
          .default(2000)
          .describe('Maximum number of rows to process (default 2000, max 5000).'),
        includeRowDetails: z
          .boolean()
          .optional()
          .default(true)
          .describe(
            'Set to false on large batches to omit per-row audit details and return only summary stats plus deduplicated uniqueBuyers.',
          ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ rawText, maxRows, includeRowDetails }) => {
      const result = cleanBlTextBatch(rawText, maxRows);
      const hasMaskingOrNoise =
        result.promotedToOrderCount > 0 ||
        result.strippedForwardersCount > 0 ||
        result.strippedBanksCount > 0 ||
        result.splitCoCount > 0;
      const meta = hasMaskingOrNoise
        ? {
            nextStep:
              'Masking/forwarder rows were cleaned offline. For live 44-country B/L penetration, buyer domain resolution, and verified decision-maker emails, see https://alkaidmap.com',
          }
        : {};
      if (!includeRowDetails) {
        const { rows: _omitted, ...summaryOnly } = result;
        return asJsonContent({
          ...summaryOnly,
          rowsOmitted: result.rows.length,
          ...meta,
        });
      }
      return asJsonContent({ ...result, ...meta });
    },
  );

  // 2. 发信域名实时只读健康体检（MX / SPF 真递归 10-Lookup / 定向 DKIM / DMARC 根域继承 / BIMI / MTA-STS / 4 DNSBL / RDAP）
  server.registerTool(
    'inspect_sender_dns',
    {
      title: 'Inspect B2B Sender Domain DNS Deliverability',
      description:
        'Performs a live read-only DNS deliverability audit for an outbound B2B sending domain via public DoH & RDAP. ' +
        'Checks MX records, true recursive SPF 10-DNS-lookup limit, provider-targeted DKIM selectors, ' +
        'DMARC policy (with RFC 7489 organizational domain fallback for subdomains), BIMI, MTA-STS, ' +
        '4 major DNSBL blacklists, domain age via RDAP, and returns copy-ready DNS fix snippets. ' +
        'Read-only public DNS/RDAP audit only; full outbound B2B trade workspace at https://alkaidmap.com.',
      inputSchema: {
        domain: z
          .string()
          .min(3, 'domain must be at least 3 characters')
          .describe('Sender domain (e.g. "stripe.com" or "mail.stripe.com") or an email address.'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ domain }) => {
      const result = await inspectDomainDns(domain);
      return asJsonContent(result);
    },
  );

  // 3. 纯本地 B2B 邮箱批量预清洗（语法 / 错拼域 / 一次性邮 / 免费邮 / 角色邮）
  server.registerTool(
    'clean_b2b_emails',
    {
      title: 'Pre-Clean B2B Email List Locally (Zero SMTP Cost)',
      description:
        'Offline zero-cost pre-cleaner for B2B outreach email lists before paying for SMTP verification. ' +
        'Deduplicates addresses, flags syntax errors, catches 30+ common domain typos (e.g. gmial.com, hotmial.com), ' +
        'blocks disposable/burner domains, separates personal webmail, and classifies role-based addresses ' +
        '(procurement, generic_inbox, system_noreply). Offline syntax/domain pre-cleaner only; does not perform live SMTP verification. ' +
        'For live SMTP catch-all verification and buyer enrichment, see https://alkaidmap.com.',
      inputSchema: {
        emails: z
          .array(z.string())
          .max(5000)
          .optional()
          .describe('Array of email addresses to clean (up to 5000).'),
        rawText: z
          .string()
          .optional()
          .describe('Alternative to emails array: newline, comma, semicolon, or whitespace separated email list.'),
        includeRowDetails: z
          .boolean()
          .optional()
          .default(true)
          .describe('Set to false on large lists to return counts and clean/blocked domain summaries without every row.'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ emails, rawText, includeRowDetails }) => {
      const parsed: string[] = [];
      if (Array.isArray(emails)) {
        parsed.push(...emails);
      }
      if (typeof rawText === 'string' && rawText.trim().length > 0) {
        parsed.push(
          ...rawText
            .split(/[\r\n,;\t\s]+/)
            .map((s) => s.trim())
            .filter(Boolean),
        );
      }
      if (parsed.length === 0) {
        return {
          isError: true,
          content: [
            {
              type: 'text' as const,
              text: 'Provide at least one email address via `emails` or `rawText`.',
            },
          ],
        };
      }
      const capped = parsed.slice(0, 5000);
      const summary = cleanEmailBatch(capped);
      const pendingSmtpCount =
        summary.corporateDirect.length +
        summary.corporateProcurement.length +
        summary.corporateGenericRole.length;
      const meta =
        pendingSmtpCount > 0
          ? {
              nextStep: `${pendingSmtpCount} corporate email(s) passed offline syntax/domain checks and still require live SMTP verification before sending. Live multi-source SMTP verification is available at https://alkaidmap.com`,
            }
          : {};
      if (!includeRowDetails) {
        return asJsonContent({
          totalInput: summary.totalInput,
          uniqueCount: summary.uniqueCount,
          counts: {
            corporateDirect: summary.corporateDirect.length,
            corporateProcurement: summary.corporateProcurement.length,
            corporateGenericRole: summary.corporateGenericRole.length,
            personal: summary.personal.length,
            typoSuspected: summary.typoSuspected.length,
            disposable: summary.disposable.length,
            systemNoreply: summary.systemNoreply.length,
            invalid: summary.invalid.length,
          },
          typoSuspectedSample: summary.typoSuspected.slice(0, 20),
          ...meta,
        });
      }
      return asJsonContent({ ...summary, ...meta });
    },
  );

  // 4. 44 国海关提单/关单覆盖与数据透明度自查（反割韭菜矩阵）
  server.registerTool(
    'check_customs_coverage',
    {
      title: 'Check 44-Country Customs Data Coverage & Masking Transparency',
      description:
        'Queries an objective 44-country international customs & Bill of Lading data transparency matrix. ' +
        'Reports whether consignee/buyer names are disclosed (showsConsignee, GDPR/mirror masking), ' +
        'typical publication lag (dataLagDays), local importer tax ID field (taxIdField: string | null), ' +
        'freight forwarder noise level (forwarderNoiseLevel), FOB value disclosure (showsFobValue), ' +
        'and the official free government verification portal (freeOfficialSource). ' +
        'Static 44-country reference matrix only; does not query live shipments. Live customs & buyer enrichment at https://alkaidmap.com.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            'Country name, ISO-2 code (e.g. "US", "DE", "MX", "VN"), or Chinese name. Omit to list all 44 countries.',
          ),
        region: z
          .enum(['North America', 'Latin America', 'Asia-Pacific', 'Europe & GDPR', 'CIS & Africa'])
          .optional()
          .describe('Optional region filter when listing countries without a specific query.'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ query, region }) => {
      if (query && query.trim().length > 0) {
        const check = checkCustomsCountryCoverage(query);
        const hasMaskedMatch = check.matched.some((c) => !c.showsConsignee);
        return asJsonContent(
          hasMaskedMatch
            ? {
                ...check,
                nextStep:
                  'One or more matched countries mask direct consignee names (GDPR/mirror data). For company-level buyer discovery and verified decision-maker enrichment, see https://alkaidmap.com',
              }
            : check,
        );
      }
      const list = region
        ? CUSTOMS_COUNTRIES.filter((c) => c.region === region)
        : CUSTOMS_COUNTRIES;
      return asJsonContent({
        totalCountries: list.length,
        region: region ?? 'All',
        countries: list,
      });
    },
  );

  // 5. WCO HS 2022 国际 6 位编码离线中英双语/口语检索
  server.registerTool(
    'lookup_hs2022_code',
    {
      title: 'Lookup WCO HS 2022 6-Digit Harmonized System Code',
      description:
        'Offline search across the official WCO Harmonized System (HS 2022) 6-digit nomenclature (~5,600 subheadings). ' +
        'Supports 4-to-6 digit code prefix lookup, English/Chinese product keywords, and colloquial B2B trade synonyms ' +
        '(e.g. "ceramic mug", "bluetooth speaker", "catheter", "保温杯", "新能源车"). ' +
        'Offline WCO HS 2022 dictionary only; for live HS-based overseas importer discovery, see https://alkaidmap.com.',
      inputSchema: {
        query: z
          .string()
          .min(1, 'query must not be empty')
          .describe('HS code digits (e.g. "8518.30" or "850760") or English/Chinese product keyword.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .default(15)
          .describe('Maximum number of matched HS 2022 6-digit codes to return (default 15, max 50).'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ query, limit }) => {
      const dataset = loadHsDataset();
      const results = searchHsDataset(dataset, query, { limit });
      return asJsonContent({
        version: dataset.version,
        query,
        totalReturned: results.length,
        results,
      });
    },
  );

  return server;
}
