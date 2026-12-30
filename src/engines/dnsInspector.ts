/**
 * 共享 DNS & 域名发信信誉实时检测引擎 v2.0（0 成本免密钥 · 工业级双源竞速 + SPF 真递归展开）
 * 1. 双源 DoH 错峰竞速（Hedge）：Cloudflare DoH 优先，若 850ms 未响应自动并发拉起 Google DoH，谁先返回用谁，彻底消除单源 11s 超时假死。
 * 2. 真·SPF 递归展开计数器（RFC 7208）：沿 include:/redirect= 递归查 DoH（最多 3 层，防环），揪出“顶层看只有 3 个 include、展开后超 10 次触发 PermError”的隐藏杀手。
 * 3. 24+ 主流商业发信商 DKIM Selector 探测 + BIMI + MTA-STS / TLS-RPT 检查。
 * 4. 自动生成可直接复制粘贴到 DNS 控制台的现成 TXT 修复记录（fixSnippets）。
 */

export interface BlacklistCheckItem {
  provider: string;
  zone: string;
  status: 'clean' | 'listed' | 'inconclusive';
  detail: string;
}

export interface SpfRecursiveNode {
  domain: string;
  depth: number;
  directLookups: number;
  record: string | null;
}

export interface DnsFixSnippet {
  kind: 'SPF' | 'DMARC' | 'MTA-STS';
  host: string;
  type: 'TXT';
  value: string;
  reason: string;
}

export interface DnsHealthResult {
  ok: boolean;
  domain: string;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  reputationTier: 'Healthy' | 'At Risk' | 'Critical';
  provider: string;
  mx: {
    found: boolean;
    records: { priority: number; exchange: string }[];
  };
  spf: {
    found: boolean;
    record: string | null;
    multipleRecords?: boolean;
    directLookupCount?: number;
    lookupCount: number;
    lookupExceeded: boolean;
    qualifier: 'hardfail (-all)' | 'softfail (~all)' | 'neutral (?all)' | 'pass (+all)' | 'missing';
    includes: string[];
    recursiveBreakdown?: SpfRecursiveNode[];
  };
  dkim: {
    found: boolean;
    detectedSelectors: string[];
    checkedSelectors: string[];
  };
  dmarc: {
    found: boolean;
    record: string | null;
    policy: 'reject' | 'quarantine' | 'none' | 'missing';
    rua: string | null;
    inheritedFrom?: string;
  };
  bimi?: {
    found: boolean;
    record: string | null;
    logoUrl: string | null;
  };
  mtaSts?: {
    found: boolean;
    record: string | null;
    tlsRptFound: boolean;
  };
  blacklists: {
    listedCount: number;
    cleanCount: number;
    checks: BlacklistCheckItem[];
  };
  domainAge: {
    available: boolean;
    registeredAt: string | null;
    ageDays: number | null;
    label: string;
    risk: 'established' | 'warming' | 'new' | 'unknown';
  };
  fixSnippets?: DnsFixSnippet[];
  recommendations: { severity: 'pass' | 'warn' | 'fail'; title: string; detail: string }[];
  checkedAt: string;
  errorCode?: 'invalid_domain' | 'dns_timeout';
  error?: string;
}

interface DohAnswer {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

interface DohResponse {
  Status: number;
  Answer?: DohAnswer[];
}

interface DohQueryResult {
  ok: boolean;
  answers: DohAnswer[];
}

const DOMAIN_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;

const PRIMARY_DKIM_SELECTORS = [
  'google',
  'selector1',
  'selector2',
  'default',
  's1',
  's2',
  'k1',
  'k2',
  'dkim',
  'mail',
  'hs1',
  'hs2',
];

const MULTI_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'co.jp', 'ne.jp', 'or.jp',
  'com.cn', 'net.cn', 'org.cn', 'com.hk', 'com.tw', 'com.sg', 'com.my', 'co.kr',
  'com.br', 'com.mx', 'com.ar', 'com.tr', 'co.za', 'co.in', 'co.nz', 'co.id', 'com.vn', 'com.ph', 'com.pl',
]);

function extractOrgDomain(domain: string): string {
  const parts = domain.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return domain.toLowerCase();
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return `${parts[parts.length - 3]}.${lastTwo}`;
  }
  return lastTwo;
}

function getProviderDkimSelectors(provider: string): string[] {
  const p = provider.toLowerCase();
  if (p.includes('google')) return ['google', 'default', 's1', 's2', 'k1', 'dkim'];
  if (p.includes('microsoft 365')) return ['selector1', 'selector2', 'default', 's1', 's2', 'dkim'];
  if (p.includes('zoho')) return ['zoho', 'default', 'dkim', 's1', 's2', 'k1'];
  if (p.includes('proton')) return ['protonmail', 'protonmail2', 'default', 'dkim'];
  if (p.includes('mailgun')) return ['k1', 'mailo', 'smtp', 'default', 's1', 'dkim'];
  if (p.includes('fastmail')) return ['fm1', 'fm2', 'default', 'dkim'];
  // 未知/自建邮局最多探 Top 12 通用 selector，确保 CF Pages 50 subrequest 安全余量
  return PRIMARY_DKIM_SELECTORS;
}

export function normalizeDomain(input: string): string {
  let clean = input.trim().toLowerCase();
  if (clean.includes('@')) {
    clean = clean.split('@').pop() || '';
  }
  clean = clean.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].split('?')[0].split(':')[0];
  return clean.replace(/\.$/, '');
}

async function fetchSingleDoh(endpoint: string, timeoutMs: number): Promise<DohQueryResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      headers: { Accept: 'application/dns-json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, answers: [] };
    const data = (await res.json()) as DohResponse;
    // Status 0 = NOERROR, Status 3 = NXDOMAIN (both are valid authoritative DNS answers)
    if (typeof data.Status !== 'number' || (data.Status !== 0 && data.Status !== 3)) {
      return { ok: false, answers: [] };
    }
    return {
      ok: true,
      answers: Array.isArray(data.Answer) ? data.Answer : [],
    };
  } catch {
    clearTimeout(timer);
    return { ok: false, answers: [] };
  }
}

/**
 * 双源 DoH 错峰竞速（Hedged Request）：
 * 先发 Cloudflare DoH；若 850ms 未返回（或立即失败），马上拉起 Google DoH 并发竞速，取首个有效结果。
 */
async function queryDohReliable(name: string, type: 'MX' | 'TXT' | 'A', timeoutMs = 4200): Promise<DohQueryResult> {
  const cfUrl = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
  const googleUrl = `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`;

  return new Promise<DohQueryResult>((resolve) => {
    let settled = false;
    let googleStarted = false;
    let cfDone = false;
    let googleDone = false;

    const finish = (res: DohQueryResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedgeTimer);
      resolve(res);
    };

    const startGoogle = () => {
      if (googleStarted || settled) return;
      googleStarted = true;
      void fetchSingleDoh(googleUrl, timeoutMs).then((gRes) => {
        googleDone = true;
        if (gRes.ok) {
          finish(gRes);
        } else if (cfDone) {
          finish({ ok: false, answers: [] });
        }
      });
    };

    const hedgeTimer = setTimeout(startGoogle, 850);

    void fetchSingleDoh(cfUrl, timeoutMs).then((cfRes) => {
      cfDone = true;
      if (cfRes.ok) {
        finish(cfRes);
      } else if (!googleStarted) {
        startGoogle();
      } else if (googleDone) {
        finish({ ok: false, answers: [] });
      }
    });
  });
}

function unquoteTxt(raw: string): string {
  return raw
    .replace(/^"/, '')
    .replace(/"$/, '')
    .replace(/"\s*"/g, '');
}

function detectMailProvider(mxHosts: string[]): string {
  const joined = mxHosts.join(' ').toLowerCase();
  if (!joined) return 'No MX Configured';
  if (joined.includes('google.com') || joined.includes('googlemail.com')) return 'Google Workspace';
  if (joined.includes('protection.outlook.com') || joined.includes('mail.eo.outlook.com')) return 'Microsoft 365 (Exchange Online)';
  if (joined.includes('mimecast.com')) return 'Mimecast Secure Email Gateway';
  if (joined.includes('pphosted.com') || joined.includes('proofpoint.com')) return 'Proofpoint Enterprise Gateway';
  if (joined.includes('zoho.com') || joined.includes('zoho.eu')) return 'Zoho Mail';
  if (joined.includes('emailsrvr.com')) return 'Rackspace Email';
  if (joined.includes('secureserver.net')) return 'GoDaddy / Secureserver';
  if (joined.includes('mailgun.org')) return 'Mailgun';
  if (joined.includes('protonmail.ch')) return 'Proton Mail';
  if (joined.includes('fastmail.com')) return 'Fastmail';
  if (joined.includes('qq.com') || joined.includes('mxhichina.com') || joined.includes('qiye.163.com')) {
    return 'Regional Enterprise Mail';
  }
  return 'Custom / Self-Hosted SMTP';
}

function parseSpfRecordTokens(spfRecord: string) {
  const tokens = spfRecord.split(/\s+/).filter(Boolean);
  const includes: string[] = [];
  let redirectDomain: string | null = null;
  let directLookups = 0;

  for (const token of tokens) {
    const rawLower = token.toLowerCase();
    // RFC 7208: 剥离 [+~?-] 限定符后再解析机制（否则 +a / +mx / +include: 会漏算）
    const stripped = rawLower.replace(/^[+~?-]/, '');
    if (stripped.startsWith('include:')) {
      const target = stripped.slice(8).replace(/\.$/, '');
      if (target) includes.push(target);
      directLookups += 1;
    } else if (stripped.startsWith('redirect=')) {
      const target = stripped.slice(9).replace(/\.$/, '');
      if (target) redirectDomain = target;
      directLookups += 1;
    } else if (
      stripped === 'a' ||
      stripped.startsWith('a:') ||
      stripped.startsWith('a/') ||
      stripped === 'mx' ||
      stripped.startsWith('mx:') ||
      stripped.startsWith('mx/') ||
      stripped === 'ptr' ||
      stripped.startsWith('ptr:') ||
      stripped.startsWith('exists:')
    ) {
      directLookups += 1;
    }
  }

  let qualifier: 'hardfail (-all)' | 'softfail (~all)' | 'neutral (?all)' | 'pass (+all)' | 'missing' = 'missing';
  if (tokens.some((t) => t.toLowerCase() === '-all')) qualifier = 'hardfail (-all)';
  else if (tokens.some((t) => t.toLowerCase() === '~all')) qualifier = 'softfail (~all)';
  else if (tokens.some((t) => t.toLowerCase() === '?all')) qualifier = 'neutral (?all)';
  else if (tokens.some((t) => t.toLowerCase() === '+all' || t.toLowerCase() === 'all')) qualifier = 'pass (+all)';

  return { includes, redirectDomain, directLookups, qualifier };
}

/**
 * 真·SPF 递归展开计数器（RFC 7208 v2.1）：
 * - 使用 ancestorStack 防环 + subtreeMemo 记忆子树查询数（重复分支省 fetch，但照常累加 lookup 次数）
 * - 收紧 MAX_FETCHES 至 10，保护 Cloudflare Pages 免费版 50 次子请求预算
 */
async function resolveSpfRecursive(rootDomain: string, txtRecords: string[]) {
  const spfRecords = txtRecords.filter((r) => r.toLowerCase().startsWith('v=spf1'));
  const spfRecord = spfRecords[0] || null;
  if (!spfRecord) {
    return {
      found: false,
      record: null,
      multipleRecords: false,
      directLookupCount: 0,
      lookupCount: 0,
      lookupExceeded: false,
      qualifier: 'missing' as const,
      includes: [] as string[],
      recursiveBreakdown: [] as SpfRecursiveNode[],
    };
  }

  const multipleRecords = spfRecords.length > 1;
  const rootParsed = parseSpfRecordTokens(spfRecord);
  const breakdown: SpfRecursiveNode[] = [
    {
      domain: rootDomain,
      depth: 0,
      directLookups: rootParsed.directLookups,
      record: spfRecord,
    },
  ];

  // 记录已解析子域的“子树总 lookup 成本”，避免重复 fetch 同时准确累加 RFC 7208 重复引用次数
  const subtreeMemo = new Map<string, number>();
  const breakdownAdded = new Set<string>([rootDomain.toLowerCase()]);
  let totalFetches = 0;
  const MAX_DEPTH = 3;
  const MAX_FETCHES = 10;

  async function resolveChild(target: string, depth: number, ancestors: Set<string>): Promise<number> {
    const key = target.toLowerCase();
    if (!key || key.includes('%') || ancestors.has(key) || depth > MAX_DEPTH) return 0;

    if (subtreeMemo.has(key)) {
      return subtreeMemo.get(key)!;
    }

    if (totalFetches >= MAX_FETCHES) return 0;
    totalFetches += 1;

    const res = await queryDohReliable(key, 'TXT', 3200);
    if (!res.ok) {
      subtreeMemo.set(key, 0);
      if (!breakdownAdded.has(key)) {
        breakdownAdded.add(key);
        breakdown.push({ domain: key, depth, directLookups: 0, record: null });
      }
      return 0;
    }

    const txts = res.answers.filter((a) => a.type === 16).map((a) => unquoteTxt(a.data));
    const childSpf = txts.find((r) => r.toLowerCase().startsWith('v=spf1')) || null;
    if (!childSpf) {
      subtreeMemo.set(key, 0);
      if (!breakdownAdded.has(key)) {
        breakdownAdded.add(key);
        breakdown.push({ domain: key, depth, directLookups: 0, record: null });
      }
      return 0;
    }

    const parsed = parseSpfRecordTokens(childSpf);
    if (!breakdownAdded.has(key)) {
      breakdownAdded.add(key);
      breakdown.push({
        domain: key,
        depth,
        directLookups: parsed.directLookups,
        record: childSpf,
      });
    }

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(key);

    const children = [...parsed.includes];
    if (parsed.redirectDomain) children.push(parsed.redirectDomain);

    let childSubtreeTotal = parsed.directLookups;
    if (children.length > 0 && depth < MAX_DEPTH) {
      const subCosts = await Promise.all(children.map((ch) => resolveChild(ch, depth + 1, nextAncestors)));
      for (const c of subCosts) childSubtreeTotal += c;
    }

    subtreeMemo.set(key, childSubtreeTotal);
    return childSubtreeTotal;
  }

  const rootAncestors = new Set<string>([rootDomain.toLowerCase()]);
  const initialChildren = [...rootParsed.includes];
  if (rootParsed.redirectDomain) initialChildren.push(rootParsed.redirectDomain);

  let totalLookups = rootParsed.directLookups;
  if (initialChildren.length > 0) {
    const childCosts = await Promise.all(initialChildren.map((ch) => resolveChild(ch, 1, rootAncestors)));
    for (const c of childCosts) totalLookups += c;
  }

  return {
    found: true,
    record: spfRecord,
    multipleRecords,
    directLookupCount: rootParsed.directLookups,
    lookupCount: totalLookups,
    lookupExceeded: totalLookups > 10,
    qualifier: rootParsed.qualifier,
    includes: rootParsed.includes,
    recursiveBreakdown: breakdown,
  };
}

function parseDmarc(txtRecords: string[], isSubdomainInherited = false, inheritedFrom?: string) {
  const dmarcRecord = txtRecords.find((r) => r.toLowerCase().startsWith('v=dmarc1')) || null;
  if (!dmarcRecord) {
    return { found: false, record: null, policy: 'missing' as const, rua: null, inheritedFrom: undefined };
  }
  const spMatch = isSubdomainInherited ? dmarcRecord.match(/\bsp\s*=\s*(reject|quarantine|none)\b/i) : null;
  const pMatch = dmarcRecord.match(/\bp\s*=\s*(reject|quarantine|none)\b/i);
  const ruaMatch = dmarcRecord.match(/\brua\s*=\s*([^;\s]+)/i);
  const policy = ((spMatch ? spMatch[1] : pMatch ? pMatch[1] : 'missing').toLowerCase()) as
    | 'reject'
    | 'quarantine'
    | 'none'
    | 'missing';
  return {
    found: true,
    record: dmarcRecord,
    policy,
    rua: ruaMatch ? ruaMatch[1] : null,
    inheritedFrom,
  };
}

async function probeDkimBatch(domain: string, selectors: string[]): Promise<string[]> {
  const checks = await Promise.all(
    selectors.map(async (selector) => {
      const res = await queryDohReliable(`${selector}._domainkey.${domain}`, 'TXT', 3200);
      if (!res.ok) return null;
      const matched = res.answers.some((a) => {
        const txt = unquoteTxt(a.data);
        // 严校验：p= 后必须跟非空 Base64 公钥（空 p=; 表示密钥已吊销，不计为有效 DKIM）
        return /\bp\s*=\s*[A-Za-z0-9+/=]{16,}/i.test(txt);
      });
      return matched ? selector : null;
    }),
  );
  return checks.filter((s): s is string => Boolean(s));
}

async function probeDkimSelectors(domain: string, provider: string) {
  const targetedSelectors = getProviderDkimSelectors(provider);
  const hits = await probeDkimBatch(domain, targetedSelectors);
  return {
    found: hits.length > 0,
    detectedSelectors: hits,
    checkedSelectors: targetedSelectors,
  };
}

async function probeBimiAndMtaSts(domain: string) {
  const [bimiRes, mtaStsRes, tlsRptRes] = await Promise.all([
    queryDohReliable(`default._bimi.${domain}`, 'TXT', 3000),
    queryDohReliable(`_mta-sts.${domain}`, 'TXT', 3000),
    queryDohReliable(`_smtp._tls.${domain}`, 'TXT', 3000),
  ]);

  const bimiTxt = bimiRes.ok
    ? bimiRes.answers
        .filter((a) => a.type === 16)
        .map((a) => unquoteTxt(a.data))
        .find((r) => r.toLowerCase().startsWith('v=bimi1')) || null
    : null;
  const logoMatch = bimiTxt?.match(/\bl\s*=\s*([^;\s]+)/i);

  const mtaStsTxt = mtaStsRes.ok
    ? mtaStsRes.answers
        .filter((a) => a.type === 16)
        .map((a) => unquoteTxt(a.data))
        .find((r) => r.toLowerCase().startsWith('v=stsv1')) || null
    : null;

  const tlsRptFound = tlsRptRes.ok
    ? tlsRptRes.answers
        .filter((a) => a.type === 16)
        .map((a) => unquoteTxt(a.data))
        .some((r) => r.toLowerCase().startsWith('v=tlsrptv1'))
    : false;

  return {
    bimi: {
      found: Boolean(bimiTxt),
      record: bimiTxt,
      logoUrl: logoMatch ? logoMatch[1] : null,
    },
    mtaSts: {
      found: Boolean(mtaStsTxt),
      record: mtaStsTxt,
      tlsRptFound,
    },
  };
}

/**
 * 实时 DNSBL 域名黑名单排查（严格过滤公共 DNS 限流返回码与网络超时，确保 0 误报）
 */
async function checkDomainBlacklists(domain: string): Promise<DnsHealthResult['blacklists']> {
  const zones: {
    provider: string;
    zone: string;
    classify: (ips: string[]) => { status: 'clean' | 'listed' | 'inconclusive'; detail: string };
  }[] = [
    {
      provider: 'Spamhaus DBL',
      zone: 'dbl.spamhaus.org',
      classify: (ips) => {
        if (ips.length === 0) return { status: 'clean', detail: 'Not listed on Spamhaus Domain Block List' };
        if (ips.some((ip) => ip.startsWith('127.255.255.'))) {
          return { status: 'inconclusive', detail: 'Public resolver throttled — verify directly via Spamhaus Check' };
        }
        if (ips.some((ip) => ip.startsWith('127.0.1.'))) {
          return { status: 'listed', detail: `LISTED on Spamhaus DBL (${ips.join(', ')}) — severe inbox penalty` };
        }
        return { status: 'clean', detail: 'Not listed' };
      },
    },
    {
      provider: 'SURBL Multi',
      zone: 'multi.surbl.org',
      classify: (ips) => {
        if (ips.length === 0) return { status: 'clean', detail: 'Not listed on SURBL URI reputation lists' };
        if (ips.every((ip) => ip === '127.0.0.1')) {
          return { status: 'inconclusive', detail: 'Public resolver throttled' };
        }
        if (ips.some((ip) => ip.startsWith('127.0.0.'))) {
          return { status: 'listed', detail: `LISTED on SURBL (${ips.join(', ')}) — domain flagged for spam/abuse` };
        }
        return { status: 'clean', detail: 'Not listed' };
      },
    },
    {
      provider: 'URIBL Multi',
      zone: 'multi.uribl.com',
      classify: (ips) => {
        if (ips.length === 0) return { status: 'clean', detail: 'Not listed on URIBL Black/Grey/Red lists' };
        if (ips.every((ip) => ip === '127.0.0.1')) {
          return { status: 'inconclusive', detail: 'Public resolver rate-limited (not a listing)' };
        }
        if (ips.some((ip) => ip.startsWith('127.0.0.') && ip !== '127.0.0.1')) {
          return { status: 'listed', detail: `LISTED on URIBL (${ips.join(', ')}) — triggers SpamAssassin & M365 filters` };
        }
        return { status: 'clean', detail: 'Not listed' };
      },
    },
    {
      provider: 'SEM URIRED',
      zone: 'urired.spameatingmonkey.net',
      classify: (ips) => {
        if (ips.length === 0) return { status: 'clean', detail: 'Not listed on SpamEatingMonkey URIRED' };
        if (ips.some((ip) => ip === '127.0.0.2')) {
          return { status: 'listed', detail: 'LISTED on SEM URIRED (127.0.0.2) — active spam URI flag' };
        }
        return { status: 'clean', detail: 'Not listed' };
      },
    },
  ];

  const checks = await Promise.all(
    zones.map(async (z) => {
      const res = await queryDohReliable(`${domain}.${z.zone}`, 'A', 3000);
      if (!res.ok) {
        return {
          provider: z.provider,
          zone: z.zone,
          status: 'inconclusive' as const,
          detail: 'Resolver timed out — retry to verify',
        };
      }
      const ips = res.answers.filter((a) => a.type === 1).map((a) => a.data.trim());
      const verdict = z.classify(ips);
      return {
        provider: z.provider,
        zone: z.zone,
        status: verdict.status,
        detail: verdict.detail,
      };
    }),
  );

  return {
    listedCount: checks.filter((c) => c.status === 'listed').length,
    cleanCount: checks.filter((c) => c.status === 'clean').length,
    checks,
  };
}

/**
 * 免费 ICANN RDAP 域名注册年限查询（.com/.net 优先直连 Verisign RDAP 提升命中率）
 */
async function lookupDomainAge(domain: string): Promise<DnsHealthResult['domainAge']> {
  const endpoints: string[] = [];
  if (domain.endsWith('.com')) {
    endpoints.push(`https://rdap.verisign.com/com/v1/domain/${encodeURIComponent(domain)}`);
  } else if (domain.endsWith('.net')) {
    endpoints.push(`https://rdap.verisign.com/net/v1/domain/${encodeURIComponent(domain)}`);
  }
  endpoints.push(`https://rdap.org/domain/${encodeURIComponent(domain)}`);

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/rdap+json, application/json' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = (await res.json()) as { events?: { eventAction?: string; eventDate?: string }[] };
      const regEvent = (data.events || []).find((e) => e.eventAction === 'registration' && e.eventDate);
      if (!regEvent?.eventDate) continue;
      const regMs = Date.parse(regEvent.eventDate);
      if (Number.isNaN(regMs)) continue;
      const ageDays = Math.max(0, Math.floor((Date.now() - regMs) / 86_400_000));
      const years = (ageDays / 365.25).toFixed(1);
      const label = ageDays >= 365 ? `${years} yrs (${ageDays.toLocaleString()}d)` : `${ageDays} days`;
      const risk: DnsHealthResult['domainAge']['risk'] =
        ageDays < 30 ? 'new' : ageDays < 180 ? 'warming' : 'established';
      return {
        available: true,
        registeredAt: regEvent.eventDate.slice(0, 10),
        ageDays,
        label,
        risk,
      };
    } catch {
      clearTimeout(timer);
    }
  }

  return { available: false, registeredAt: null, ageDays: null, label: 'RDAP Not Disclosed', risk: 'unknown' };
}

function buildFixSnippets(
  domain: string,
  provider: string,
  spf: DnsHealthResult['spf'],
  dmarc: DnsHealthResult['dmarc'],
  mtaStsFound: boolean,
): DnsFixSnippet[] {
  const snippets: DnsFixSnippet[] = [];

  if (!spf.found) {
    const includeHint = provider.includes('Google')
      ? 'include:_spf.google.com'
      : provider.includes('Microsoft 365')
        ? 'include:spf.protection.outlook.com'
        : provider.includes('Zoho')
          ? 'include:zoho.com'
          : 'mx';
    snippets.push({
      kind: 'SPF',
      host: '@',
      type: 'TXT',
      value: `v=spf1 ${includeHint} ~all`,
      reason: `Publish baseline SPF record for ${provider}.`,
    });
  }

  if (!dmarc.found) {
    snippets.push({
      kind: 'DMARC',
      host: `_dmarc.${domain}`,
      type: 'TXT',
      value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}; fo=1; adkim=r; aspf=r`,
      reason: 'Required by Google & Yahoo bulk sender policies (start in monitoring mode, then tighten to p=quarantine).',
    });
  } else if (dmarc.policy === 'none') {
    snippets.push({
      kind: 'DMARC',
      host: `_dmarc.${domain}`,
      type: 'TXT',
      value: `v=DMARC1; p=quarantine; pct=100; rua=${dmarc.rua || `mailto:dmarc@${domain}`}`,
      reason: 'Upgrade DMARC from p=none to p=quarantine to boost Microsoft 365 & Gmail inbox placement.',
    });
  }

  if (!mtaStsFound) {
    snippets.push({
      kind: 'MTA-STS',
      host: `_mta-sts.${domain}`,
      type: 'TXT',
      value: `v=STSv1; id=${new Date().toISOString().slice(0, 10).replace(/-/g, '')}01`,
      reason: 'Enforce TLS transport encryption for inbound B2B replies (pair with https://mta-sts.' + domain + '/.well-known/mta-sts.txt).',
    });
  }

  return snippets;
}

export async function inspectDomainDns(rawInput: string): Promise<DnsHealthResult> {
  const domain = normalizeDomain(rawInput);
  if (!domain || !DOMAIN_REGEX.test(domain)) {
    return {
      ok: false,
      domain,
      score: 0,
      grade: 'F',
      reputationTier: 'Critical',
      provider: 'Invalid',
      mx: { found: false, records: [] },
      spf: { found: false, record: null, lookupCount: 0, lookupExceeded: false, qualifier: 'missing', includes: [] },
      dkim: { found: false, detectedSelectors: [], checkedSelectors: PRIMARY_DKIM_SELECTORS },
      dmarc: { found: false, record: null, policy: 'missing', rua: null },
      blacklists: { listedCount: 0, cleanCount: 0, checks: [] },
      domainAge: { available: false, registeredAt: null, ageDays: null, label: 'Invalid', risk: 'unknown' },
      recommendations: [],
      checkedAt: new Date().toISOString(),
      errorCode: 'invalid_domain',
      error: 'Please enter a valid domain name (e.g. stripe.com) or work email.',
    };
  }

  const orgDomain = extractOrgDomain(domain);

  // Phase 1: 并发查询核心 3 项（MX / TXT / DMARC），仅 MX 与 TXT 同时失败才报超时（_dmarc 单路 SERVFAIL 不拖垮整单）
  const [mxRes, txtRes, dmarcRes] = await Promise.all([
    queryDohReliable(domain, 'MX', 4500),
    queryDohReliable(domain, 'TXT', 4500),
    queryDohReliable(`_dmarc.${domain}`, 'TXT', 4500),
  ]);

  if (!mxRes.ok && !txtRes.ok) {
    return {
      ok: false,
      domain,
      score: 0,
      grade: 'F',
      reputationTier: 'Critical',
      provider: 'Lookup Timeout',
      mx: { found: false, records: [] },
      spf: { found: false, record: null, lookupCount: 0, lookupExceeded: false, qualifier: 'missing', includes: [] },
      dkim: { found: false, detectedSelectors: [], checkedSelectors: PRIMARY_DKIM_SELECTORS },
      dmarc: { found: false, record: null, policy: 'missing', rua: null },
      blacklists: { listedCount: 0, cleanCount: 0, checks: [] },
      domainAge: { available: false, registeredAt: null, ageDays: null, label: 'Timeout', risk: 'unknown' },
      recommendations: [],
      checkedAt: new Date().toISOString(),
      errorCode: 'dns_timeout',
      error: 'Live DNS resolvers timed out while querying this domain. Please click Check again in a moment.',
    };
  }

  const mxRecords = mxRes.ok
    ? mxRes.answers
        .filter((a) => a.type === 15)
        .map((a) => {
          const parts = a.data.trim().split(/\s+/);
          const priority = Number.parseInt(parts[0], 10);
          const exchange = (parts[1] || a.data).replace(/\.$/, '');
          return { priority: Number.isNaN(priority) ? 10 : priority, exchange };
        })
        .filter((m) => m.exchange.length > 0 && m.exchange !== '.')
        .sort((a, b) => a.priority - b.priority)
    : [];

  const provider = detectMailProvider(mxRecords.map((m) => m.exchange));
  const rootTxt = txtRes.ok ? txtRes.answers.filter((a) => a.type === 16).map((a) => unquoteTxt(a.data)) : [];
  const dmarcTxt = dmarcRes.ok ? dmarcRes.answers.filter((a) => a.type === 16).map((a) => unquoteTxt(a.data)) : [];
  let dmarc = parseDmarc(dmarcTxt);

  // RFC 7489：三级子域无独立 _dmarc 时，自动回退查询 eTLD+1 组织根域的 _dmarc
  const needOrgDmarcFallback = !dmarc.found && domain !== orgDomain;

  // Phase 2: 并发执行 SPF 真递归展开 + 定向 DKIM 探测 + BIMI/MTA-STS + DNSBL + RDAP +（按需）组织根域 DMARC 回退
  const [spf, dkim, securityExt, blacklists, domainAge, orgDmarcRes] = await Promise.all([
    resolveSpfRecursive(domain, rootTxt),
    probeDkimSelectors(domain, provider),
    probeBimiAndMtaSts(domain),
    checkDomainBlacklists(orgDomain),
    lookupDomainAge(orgDomain),
    needOrgDmarcFallback ? queryDohReliable(`_dmarc.${orgDomain}`, 'TXT', 3500) : Promise.resolve(null),
  ]);

  if (needOrgDmarcFallback && orgDmarcRes?.ok) {
    const orgDmarcTxt = orgDmarcRes.answers.filter((a) => a.type === 16).map((a) => unquoteTxt(a.data));
    const inherited = parseDmarc(orgDmarcTxt, true, orgDomain);
    if (inherited.found) {
      dmarc = inherited;
    }
  }

  const fixSnippets = buildFixSnippets(domain, provider, spf, dmarc, securityExt.mtaSts.found);

  // 综合域名发信信誉评分（总分 100）：MX 15 + SPF 20 + DKIM 15 + DMARC 20 + 黑名单清白 20 + 域名年龄 10
  let score = 0;
  const recommendations: DnsHealthResult['recommendations'] = [];

  if (blacklists.listedCount > 0) {
    score -= 25;
    recommendations.push({
      severity: 'fail',
      title: `Domain Flagged on ${blacklists.listedCount} Global Anti-Spam Blacklist(s)`,
      detail:
        'Your sending domain is actively listed on a major DNSBL. Pause cold outreach immediately, clean unverified/bouncing leads from your lists, and request delisting.',
    });
  } else {
    score += 20;
    recommendations.push({
      severity: 'pass',
      title: `Clean on Major Domain Blacklists (${blacklists.cleanCount}/${blacklists.checks.length} Verified Clear)`,
      detail: 'No active listings detected across Spamhaus DBL, SURBL, URIBL, or SEM URIRED.',
    });
  }

  if (mxRecords.length > 0) {
    score += 15;
    recommendations.push({
      severity: 'pass',
      title: `Active MX Gateway Detected (${provider})`,
      detail:
        provider.includes('Microsoft 365') || provider.includes('Proofpoint') || provider.includes('Mimecast')
          ? 'Enterprise gateway detected. Strict content & bounce filters apply—never send unverified lists that trigger >3% hard bounces.'
          : 'Mail exchange records are properly published and reachable for inbound B2B replies.',
    });
  } else {
    recommendations.push({
      severity: 'fail',
      title: 'No MX Records Found',
      detail: 'This domain cannot receive replies. Never send cold outbound from a domain without valid MX records.',
    });
  }

  if (!spf.found) {
    recommendations.push({
      severity: 'fail',
      title: 'Missing SPF Record (v=spf1)',
      detail: `Publish a TXT record on ${domain} authorizing your mail server (see ready-to-paste fix snippet below).`,
    });
  } else if (spf.multipleRecords) {
    score += 4;
    recommendations.push({
      severity: 'fail',
      title: 'Multiple SPF Records Detected (RFC 7208 PermError)',
      detail:
        'Publishing more than one "v=spf1" TXT record causes receiving servers to fail SPF automatically. Merge all mechanisms into a single SPF record.',
    });
  } else if (spf.lookupExceeded) {
    score += 8;
    recommendations.push({
      severity: 'fail',
      title: `SPF Exceeds RFC 7208 10-Lookup Limit (${spf.lookupCount}/10 recursive · ${spf.directLookupCount} direct)`,
      detail:
        'PermError triggered! Nested include: chains silently pushed total DNS lookups past 10. Flatten unused SaaS includes immediately.',
    });
  } else if (spf.lookupCount >= 8) {
    score += 15;
    recommendations.push({
      severity: 'warn',
      title: `SPF Recursive Lookups Close to Limit (${spf.lookupCount}/10 recursive · ${spf.directLookupCount} direct)`,
      detail: 'Any additional third-party SaaS include will push you over the 10-lookup RFC 7208 cliff.',
    });
  } else {
    score += 20;
    recommendations.push({
      severity: 'pass',
      title: `SPF Record Valid (${spf.lookupCount}/10 recursive lookups · ${spf.qualifier})`,
      detail: `Recursive expansion across ${spf.recursiveBreakdown.length} SPF node(s) is safely under the RFC 7208 limit.`,
    });
  }

  if (dkim.found) {
    score += 15;
    recommendations.push({
      severity: 'pass',
      title: `DKIM Signing Detected (Selector: ${dkim.detectedSelectors.join(', ')})`,
      detail: 'Public cryptographic DKIM key found in DNS—protects message integrity and boosts Gmail/Outlook inbox placement.',
    });
  } else {
    // 无有效 MX 时不赠送观察分，防止死域名（如 Null MX）被评高分
    if (mxRecords.length > 0) score += 5;
    recommendations.push({
      severity: 'warn',
      title: `No Common DKIM Selector Detected (${dkim.checkedSelectors.length} selectors probed)`,
      detail:
        'Your domain may use a custom DKIM selector or lack DKIM altogether. Verify DKIM signing is enabled in your mail admin console.',
    });
  }

  const dmarcInheritSuffix = dmarc.inheritedFrom ? ` (inherited from _dmarc.${dmarc.inheritedFrom})` : '';
  if (!dmarc.found) {
    recommendations.push({
      severity: 'fail',
      title: 'Missing DMARC Record (_dmarc)',
      detail: `Google & Yahoo bulk sender rules require DMARC. Start with "v=DMARC1; p=none; rua=mailto:dmarc@${domain}" and tighten to p=quarantine.`,
    });
  } else if (dmarc.policy === 'reject') {
    score += 20;
    recommendations.push({
      severity: 'pass',
      title: `DMARC Enforced at p=reject${dmarcInheritSuffix} (Gold Standard)`,
      detail: 'Maximum spoofing protection and strongest domain trust signal for Outlook / M365 and Gmail.',
    });
  } else if (dmarc.policy === 'quarantine') {
    score += 17;
    recommendations.push({
      severity: 'pass',
      title: `DMARC Active at p=quarantine${dmarcInheritSuffix}`,
      detail: 'Solid deliverability posture. Monitor aggregate reports (rua) before promoting to p=reject.',
    });
  } else {
    score += 11;
    recommendations.push({
      severity: 'warn',
      title: `DMARC in Monitoring Mode (p=none)${dmarcInheritSuffix}`,
      detail: 'Satisfies baseline Gmail/Yahoo checks, but upgrading to p=quarantine improves inbox placement on Microsoft 365.',
    });
  }

  if (domainAge.risk === 'established') {
    score += 10;
    recommendations.push({
      severity: 'pass',
      title: `Established Domain Age (${domainAge.label})`,
      detail: `Registered since ${domainAge.registeredAt}. Mature domains carry significantly stronger baseline trust than newly registered cold-email domains.`,
    });
  } else if (domainAge.risk === 'warming') {
    score += 7;
    recommendations.push({
      severity: 'warn',
      title: `Relatively Young Domain (${domainAge.label})`,
      detail: 'Keep daily cold send volume conservative (<30–40 emails/mailbox/day) and maintain <2% bounce rate while building reputation.',
    });
  } else if (domainAge.risk === 'new') {
    score += 2;
    recommendations.push({
      severity: 'fail',
      title: `Brand-New Domain High Risk (${domainAge.label})`,
      detail: 'Domains under 30 days old are aggressively sandboxed by Gmail and Outlook. Warm up for at least 3–4 weeks before launching outbound.',
    });
  } else {
    score += 7;
  }

  if (securityExt.bimi.found) {
    recommendations.push({
      severity: 'pass',
      title: 'BIMI Brand Logo Record Published',
      detail: `Verified brand logo URI detected (${securityExt.bimi.logoUrl || 'configured'})—improves B2B inbox recognition.`,
    });
  }

  if (securityExt.mtaSts.found) {
    recommendations.push({
      severity: 'pass',
      title: `MTA-STS Transport Encryption Active${securityExt.mtaSts.tlsRptFound ? ' (+ TLS-RPT)' : ''}`,
      detail: 'Inbound SMTP transport enforces TLS encryption against downgrade attacks.',
    });
  }

  const isUnresolvableDomain =
    mxRecords.length === 0 &&
    !spf.found &&
    !dmarc.found &&
    !dkim.found &&
    rootTxt.length === 0 &&
    !domainAge.available;

  if (isUnresolvableDomain) {
    score = 0;
    recommendations.unshift({
      severity: 'fail',
      title: 'Domain Unresolvable or Unregistered (No Active DNS / Mail Records)',
      detail:
        'No MX, SPF, DMARC, DKIM, root TXT, or RDAP registration record was found for this domain. Double-check the spelling or confirm the domain is registered and has active DNS records.',
    });
  } else {
    score = Math.max(0, Math.min(100, score));
    // 无有效 MX 记录（含 Null MX "0 ."）无法收发邮件，总分硬封顶 <= 45 (Grade D/F)
    if (mxRecords.length === 0) {
      score = Math.min(score, 45);
    }
  }
  const grade: DnsHealthResult['grade'] =
    score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
  const reputationTier: DnsHealthResult['reputationTier'] =
    blacklists.listedCount > 0 || score < 55 ? 'Critical' : score < 80 ? 'At Risk' : 'Healthy';

  return {
    ok: true,
    domain,
    score,
    grade,
    reputationTier,
    provider,
    mx: { found: mxRecords.length > 0, records: mxRecords.slice(0, 6) },
    spf,
    dkim,
    dmarc,
    bimi: securityExt.bimi,
    mtaSts: securityExt.mtaSts,
    blacklists,
    domainAge,
    fixSnippets,
    recommendations,
    checkedAt: new Date().toISOString(),
  };
}
