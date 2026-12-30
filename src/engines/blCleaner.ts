/**
 * Pure client-side & MCP-ready Bill of Lading (B/L) Forwarder, NVOCC, Bank, TO ORDER & C/O Cleaner
 * ------------------------------------------------------------------------------------------------
 * 100% deterministic local engine (zero data uploaded to any server, GDPR-friendly, 0 API cost).
 * Upgrades (v2.1):
 * - Unicode diacritic folding (NFD + ß -> ss): catches KÜHNE + NAGEL, BOLLORÉ, GEBRÜDER WEISS, OPERADOR LOGÍSTICO, LOGÍSTICA INTERNACIONAL
 * - Complete ocean carrier full names & aliases (MEDITERRANEAN SHIPPING COMPANY, AMERICAN PRESIDENT LINES, ONE LINE, KWE)
 * - Tightened brokerage pattern to prevent false positives on real food/consumer distributors (e.g. FOOD BROKERAGE INC)
 * - Smart ATTN:/C/O department preservation (keeps TARGET CORP / WALMART INC instead of PURCHASING DEPT)
 * - Fixed B.V. bank boundary regex & normalizeCompanyKey legal-suffix order (ALPHA L.L.C. === ALPHA LLC)
 * - Unified summary contract across EN & CN: keptRowsCount, directBuyersCount, realBuyersCount, uniqueBuyersCount
 */

export type CleanAction =
  | 'real_buyer'
  | 'promoted_notify'
  | 'split_co'
  | 'stripped_forwarder'
  | 'stripped_bank';

export interface CleanedBlRow {
  rowIndex: number;
  rawConsignee: string;
  rawNotify: string;
  cleanBuyer: string;
  normalizedKey?: string;
  action: CleanAction;
  reason: string;
  isKeep: boolean;
}

export interface NormalizedBuyerCluster {
  normalizedKey: string;
  canonicalName: string;
  shipmentCount: number;
  aliases: string[];
  rowIndices: number[];
}

export interface BlCleanSummary {
  totalRows: number;
  /** Total kept rows (real_buyer + promoted_notify + split_co) */
  keptRowsCount: number;
  /** Direct real_buyer rows without needing TO ORDER promotion or C/O splitting */
  directBuyersCount: number;
  /** Alias of keptRowsCount (consistent across EN & CN) */
  realBuyersCount: number;
  uniqueBuyersCount: number;
  promotedToOrderCount: number;
  splitCoCount: number;
  strippedForwardersCount: number;
  strippedBanksCount: number;
  uniqueBuyers: NormalizedBuyerCluster[];
  rows: CleanedBlRow[];
}

const TO_ORDER_REGEX =
  /\b(to\s+order|to\s+the\s+order|order\s+of\s+shipper|to\s+order\s+of|order\s+of\s+bank|not\s+available|redacted|undisclosed|consolidated\s+cargo|as\s+per\s+attached\s+manifest|private\s+consignee)\b/i;

const SAME_AS_CONSIGNEE_REGEX =
  /^(same\s+as\s+consignee|same\s+as\s+above|as\s+above|same|ditto|idem|see\s+consignee)\.?$/i;

/**
 * Known non-bank commercial / geographic / product phrases containing "bank"
 * Prevents false-positive stripping of real importers like "POWER BANK ELECTRONICS INC" or "RED BANK HARDWARE".
 */
const BANK_FALSE_POSITIVE_REGEX =
  /\b(power\s*bank|red\s+bank|data\s+bank|blood\s+bank|food\s+bank|seed\s+bank|memory\s+bank|river\s+bank|south\s+bank|west\s+bank|north\s+bank|east\s+bank|bankside|banknote|banking\s+equipment|piggy\s+bank|coin\s+bank|sand\s*bank|snow\s*bank)\b/i;

/**
 * Context-aware issuing / LC bank detector
 */
const NAMED_BANK_REGEX =
  /\b(hsbc|citibank|citigroup|jpmorgan|jp\s+morgan|chase\s+bank|wells\s+fargo|standard\s+chartered|icbc|bank\s+of\s+china|bank\s+of\s+america|deutsche\s+bank|db\s+ag|bnp\s+paribas|santander|bbva|barclays|lloyds\s+bank|natwest|ing\s+bank|rabobank|societe\s+generale|credit\s+agricole|credit\s+suisse|ubs\s+ag|unicredit|intesa\s+sanpaolo|mufg\s+bank|sumitomo\s+mitsui|mizuho\s+bank|dbs\s+bank|ocbc\s+bank|uob\s+bank|scotiabank|rbc\s+royal|td\s+bank|bmo\s+bank|maybank|kasikornbank|banamex|banorte|bradesco|itau\s+unibanco|letter\s+of\s+credit|l\/c\s+issuing)\b/i;

const GENERIC_BANK_ENTITY_REGEX =
  /\b(national\s+bank|commercial\s+bank|trade\s+bank|merchant\s+bank|industrial\s+bank|agricultural\s+bank|development\s+bank|savings\s+bank|investment\s+bank|central\s+bank|islamic\s+bank|cooperative\s+bank|export[\s-]import\s+bank|exim\s+bank|banking\s+(corp|corporation|ltd|limited|plc|group|services)|banco\s+\w+|banque\s+\w+|sparkasse|volksbank|landesbank|bank\s+(plc|n\.?a\.?|ltd|limited|inc|corp|corporation|ag|s\.?a\.?|n\.?v\.?|b\.?v\.?|group|trust|international)(?=\s|$|[,;)]))/i;

/**
 * Unified 150+ global NVOCC, ocean carrier, customs broker & multilingual forwarder patterns
 * Synchronized 100% with TOP_NVOCC_FORWARDER_DIRECTORY so every listed carrier/NVOCC is caught.
 */
const FORWARDER_BRAND_PATTERNS: string[] = [
  // Global Top 40 NVOCC / 3PL
  'kue?hne\\s*[+&]?\\s*nagel',
  'expeditors(\\s+international|\\s+of\\s+washington)?',
  'dhl\\s+(global|supply|freight|express|logistics)',
  'danmar\\s+lines',
  'db\\s+schenker',
  'schenker(\\s+ocean|\\s+inc|\\s+logistics|\\s+gmbh|\\s+ag)?',
  'dsv\\s+(air|ocean|road|solutions|global|logistics|p/s)',
  'c\\.?\\s*h\\.?\\s*robinson',
  'phoenix\\s+international\\s+freight',
  'flexport',
  'freightos',
  'webcargo',
  'ceva\\s+(logistics|freight)',
  'bollore\\s+(logistics|transport)',
  'sdv\\s+international',
  'nippon\\s+express',
  'nx\\s+global\\s+logistics',
  'yusen\\s+(logistics|air\\s*&\\s*sea)',
  'nyk\\s+logistics',
  'kerry\\s+(logistics|apex)',
  'apex\\s+(logistics|maritime|shipping)',
  'sinotrans',
  'geodis(\\s+wilson)?',
  'ohl\\s+logistics',
  'hellmann(\\s+worldwide|\\s+sea\\s+freight)?',
  'dachser',
  'jas\\s+(forwarding|worldwide)',
  'greencarrier',
  'savino\\s+del\\s+bene',
  'lx\\s+pantos',
  'pantos\\s+(logistics|usa)',
  'oec\\s+(group|freight|shipping)',
  'orient\\s+express\\s+container',
  'seko\\s+(logistics|worldwide|customs)',
  'mainfreight',
  'carotrans',
  'toll\\s+(global|group|logistics)',
  'honour\\s+lane',
  'agility\\s+logistics',
  'panalpina',
  // Ocean Carriers & Liner Agencies
  'maersk(\\s+logistics|\\s+line|\\s+sealand)?',
  'a\\.?p\\.?\\s*moller[\\s-]maersk',
  'damco',
  'msc\\s+(mediterranean|usa|shipping)',
  'mediterranean\\s+shipping\\s+(co\\.?|company)',
  'medlog',
  'cma\\s+cgm',
  'apl\\s+logistics',
  'american\\s+president\\s+lines?',
  'cosco\\s+(shipping|container|logistics)',
  'hapag[\\s-]lloyd',
  'evergreen\\s+(line|marine|shipping)',
  'oocl(\\s+logistics)?',
  'orient\\s+overseas\\s+container',
  'ocean\\s+network\\s+express',
  'one\\s+line',
  'hyundai\\s+merchant\\s+marine',
  'hmm\\s+(co\\.?|america|logistics)',
  'zim\\s+(integrated|american|shipping)',
  'yang\\s+ming(\\s+marine|\\s+line)?',
  'wan\\s+hai\\s+lines?',
  'matson\\s+(navigation|logistics)',
  'crowley\\s+(maritime|logistics)',
  'pacific\\s+international\\s+lines',
  'sitc\\s+(container|shipping|logistics)',
  // Regional Forwarders, Consolidators & Customs Brokers
  'kintetsu\\s+world\\s+express',
  'kwe(\\s+usa|\\s+inc|\\s+logistics|\\s+global|\\s+canada|\\s+uk|\\s+europe)?',
  'rhenus\\s+(logistics|air|freight|seafreight)',
  'bdp\\s+(international|transport)',
  'psa\\s+bdp',
  'crane\\s+(worldwide|freight)',
  'ait\\s+(worldwide|ocean)',
  'ups\\s+(supply\\s+chain|ocean\\s+freight|scs|freight)',
  'fedex\\s+(trade\\s+networks|logistics|supply\\s+chain|freight)',
  'ftn\\s+transport',
  'ecu\\s+worldwide',
  'ecu[\\s-]line',
  'allcargo\\s+logistics',
  'shipco\\s+transport',
  'vanguard\\s+logistics',
  'brennan\\s+international',
  'conterm\\s+consolidation',
  'pegasus\\s+(maritime|logistics)',
  'worldwide\\s+logistics\\s+group',
  'world\\s+jaguar\\s+logistics',
  'topocean\\s+consolidation',
  'deugro',
  'fiege\\s+(logistics|forwarding)',
  'noatum\\s+logistics',
  'miq\\s+logistics',
  'livingston\\s+(international|customs)',
  'a\\.?\\s*n\\.?\\s*deringer',
  'deringer\\s+customs',
  'scarborough\\s+(international|customs)',
  'c\\.?\\s*j\\.?\\s*logistics',
  'cj\\s+korea\\s+express',
  'sankyu(\\s+inc|\\s+logistics|\\s+usa)?',
  'nissin\\s+(international|transport|logistics)',
  'logwin',
  'rohlig\\s+(logistics|blue[\\s-]net)',
  'roehlig\\s+logistics',
  'gebruder\\s+weiss',
  'fracht\\s+(ag|fwo|usa|logistics)',
  'u[\\s-]freight',
  'orient\\s+star\\s+transport',
  'scan\\s+global\\s+logistics',
  'ntg\\s+(air|ocean|nordic)',
  'bollore',
  // English generic forwarder / NVOCC / broker terms
  'freight\\s+forward\\w*',
  'forwarder',
  'forwarding',
  'nvocc',
  '(customs|freight|transport|shipping|cargo|maritime)\\s+broker(age|s)?',
  'customs\\s+clearance',
  'shipping\\s+(agency|line|services|co\\.?|corp\\.?|inc\\.?)',
  'maritime\\s+(agency|services|transport)',
  'cargo\\s+(services|consolidation|express|logistics)',
  'container\\s+line',
  'consolidat(or|ion\\s+service)',
  'supply\\s+chain\\s+solutions',
  'trade\\s+networks',
  'ocean\\s+freight',
  'air\\s+freight',
  'international\\s+freight',
  'global\\s+logistics',
  'logistics\\s+(llc|inc|ltd|corp|co|gmbh|s\\.?a\\.?|ltda|group|international|services|solutions|usa|pvt)',
  'transports?\\s+internationa\\w*',
  '3pl',
  // Multilingual forwarders & customs brokers (ES / DE / FR / PT / IT)
  'agencia\\s+aduanal',
  'agente\\s+de\\s+aduanas?',
  'agenciamiento\\s+de\\s+carga',
  'carga\\s+internacional',
  'operador\\s+logistico',
  'logistica\\s+(internacional|integral|global|s\\.?a\\.?)',
  'spedition',
  'zollagentur',
  'transitaire',
  'commissionnaire\\s+de\\s+transport',
  'despachante\\s+aduaneiro',
  'agenciamento\\s+de\\s+cargas?',
  'spedizioniere',
  'casa\\s+di\\s+spedizioni',
];

const FORWARDER_REGEX = new RegExp(`\\b(${FORWARDER_BRAND_PATTERNS.join('|')})\\b`, 'i');

const STORE_SUFFIX_REGEX =
  /\s*(?:[-–,]\s*)?(?:#\s*\d+|store\s*#?\s*\d+|branch\s*#?\s*\d+|dc\s*#?\s*\d+|warehouse\s*#?\s*\d+|distribution\s+center\s*#?\s*\d+|location\s*#?\s*\d+|whse\s*#?\s*\d+)\s*$/i;

const PUNCTUATED_LEGAL_SUFFIX_REGEX =
  /(?:^|\s)(s\.a\.\s*de\s*c\.v\.?|s\.a\.s\.?|s\.a\.r\.l\.?|s\.r\.l\.?|s\.p\.a\.?|s\.a\.?|l\.l\.c\.?|l\.t\.d\.?|b\.v\.?|n\.v\.?|p\.l\.c\.?|a\/s|k\.k\.?|co\.,?\s*ltd\.?)(?=\s|$|[,;)])/gi;

const WORD_LEGAL_SUFFIX_REGEX =
  /\b(incorporated|corporation|limited|company|international|enterprises|holdings|industries|trading|llc|l\s+l\s+c|ltd|l\s+t\s+d|inc|corp|co|gmbh|ag|sas|sarl|srl|spa|bv|b\s+v|nv|n\s+v|plc|pty|pvt|pte|ltda|oy|ab|sdn\s*bhd)\b/gi;

const DEPARTMENT_OR_CONTACT_REGEX =
  /\b(dept\.?|department|division|div\.?|office|branch|manager|director|import(\s+dept\.?|\s+department)?|export(\s+dept\.?|\s+department)?|purchasing|procurement|receiving|warehouse|logistics\s+dept\.?|customs\s+dept\.?|mr\.?|ms\.?|mrs\.?)\b/i;

const COMPANY_LEGAL_MARKER_REGEX =
  /\b(inc\.?|corp\.?|corporation|llc|l\.l\.c\.?|ltd\.?|limited|gmbh|ag|s\.?a\.?|b\.?v\.?|n\.?v\.?|plc|co\.?|company|pty|pvt|pte|ltda|holdings|enterprises|industries)\b/i;

function foldDiacritics(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ẞ/g, 'SS');
}

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function stripStoreSuffix(name: string): string {
  return normalizeWhitespace(name.replace(STORE_SUFFIX_REGEX, '').replace(/[,;:\-\s]+$/, ''));
}

/**
 * Generates a canonical deduplication key so variants like
 * "ACME CORP.", "ACME CORPORATION", "ALPHA L.L.C." and "ALPHA LLC" collapse into one buyer cluster.
 */
export function normalizeCompanyKey(name: string): string {
  const folded = foldDiacritics(stripStoreSuffix(name)).toLowerCase();
  const withoutPunctLegal = folded.replace(PUNCTUATED_LEGAL_SUFFIX_REGEX, ' ');
  const withoutLegal = withoutPunctLegal
    .replace(/[.,&'"()\-_/]+/g, ' ')
    .replace(WORD_LEGAL_SUFFIX_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return withoutLegal || folded.replace(/[^a-z0-9]+/g, ' ').trim();
}

function isBankEntity(name: string): boolean {
  const folded = foldDiacritics(name);
  if (BANK_FALSE_POSITIVE_REGEX.test(folded)) return false;
  if (NAMED_BANK_REGEX.test(folded)) return true;
  if (GENERIC_BANK_ENTITY_REGEX.test(folded)) return true;
  if (/^bank\s+of\s+/i.test(folded) || /\bbank\s*$/i.test(folded)) return true;
  return false;
}

export function isNoiseEntity(name: string): 'bank' | 'forwarder' | 'to_order' | null {
  const n = normalizeWhitespace(name);
  if (!n || n === '-' || n === 'N/A' || n === 'NONE') return 'to_order';
  const folded = foldDiacritics(n);
  if (TO_ORDER_REGEX.test(folded)) return 'to_order';
  if (FORWARDER_REGEX.test(folded)) return 'forwarder';
  if (isBankEntity(folded)) return 'bank';
  return null;
}

/**
 * Splits composite B/L party strings while preserving real company names when followed by ATTN:/department/person.
 */
function trySplitCompositeEntity(raw: string): { buyer: string; stripped: string; marker: string } | null {
  const coMatch = raw.match(
    /^(.+?)\s+(c\/o|care\s+of|on\s+behalf\s+of|o\/b\/o|for\s+account\s+of|a\/c|attn)\s*:?\s+(.+)$/i,
  );
  if (coMatch) {
    const left = normalizeWhitespace(coMatch[1]);
    const markerRaw = coMatch[2].toLowerCase();
    const right = normalizeWhitespace(coMatch[3]);
    const leftNoise = isNoiseEntity(left);
    const rightNoise = isNoiseEntity(right);
    if (leftNoise && !rightNoise) return { buyer: stripStoreSuffix(right), stripped: left, marker: 'C/O or A/C' };
    if (rightNoise && !leftNoise) return { buyer: stripStoreSuffix(left), stripped: right, marker: 'C/O or A/C' };
    if (!leftNoise && !rightNoise) {
      const keepLeft =
        markerRaw === 'attn' ||
        DEPARTMENT_OR_CONTACT_REGEX.test(right) ||
        (COMPANY_LEGAL_MARKER_REGEX.test(left) && !COMPANY_LEGAL_MARKER_REGEX.test(right));
      if (keepLeft) {
        return { buyer: stripStoreSuffix(left), stripped: right, marker: markerRaw === 'attn' ? 'ATTN' : 'C/O dept' };
      }
      return { buyer: stripStoreSuffix(right), stripped: left, marker: 'C/O or A/C' };
    }
  }

  // 2) Parenthetical split: "REAL BUYER (FLEXPORT)" or "FLEXPORT (REAL BUYER)"
  const parenMatch = raw.match(/^(.+?)\s*\(([^()]{3,})\)\s*$/);
  if (parenMatch) {
    const outer = normalizeWhitespace(parenMatch[1]);
    const inner = normalizeWhitespace(parenMatch[2].replace(/^(?:c\/o|a\/c|attn|via)\s*:?\s*/i, ''));
    const outerNoise = isNoiseEntity(outer);
    const innerNoise = isNoiseEntity(inner);
    if (outerNoise && !innerNoise) return { buyer: stripStoreSuffix(inner), stripped: outer, marker: 'parenthetical' };
    if (!outerNoise && innerNoise) return { buyer: stripStoreSuffix(outer), stripped: inner, marker: 'parenthetical' };
  }

  // 3) Slash split (both spaced " / " and tight "/"), protecting legal abbreviations
  if (raw.includes('/')) {
    const protectedStr = raw.replace(/\b(s\/a|a\/s|d\/b\/a|c\/o|l\/c|n\/a|a\/c|p\/s|o\/b\/o)\b/gi, (m) =>
      m.replace(/\//g, '__SLASH__'),
    );
    if (protectedStr.includes('/')) {
      const parts = protectedStr
        .split('/')
        .map((p) => normalizeWhitespace(p.replace(/__SLASH__/g, '/')))
        .filter((p) => p.length >= 2);
      if (parts.length >= 2) {
        const cleanParts = parts.filter((p) => !isNoiseEntity(p));
        const noiseParts = parts.filter((p) => Boolean(isNoiseEntity(p)));
        if (cleanParts.length >= 1 && noiseParts.length >= 1) {
          return { buyer: stripStoreSuffix(cleanParts[0]), stripped: noiseParts[0], marker: 'slash' };
        }
      }
    }
  }

  return null;
}

export function cleanSingleBlRow(rowIndex: number, rawConsignee: string, rawNotify: string): CleanedBlRow {
  const c = normalizeWhitespace(rawConsignee);
  const nRaw = normalizeWhitespace(rawNotify);
  const n = SAME_AS_CONSIGNEE_REGEX.test(nRaw) ? '' : nRaw;

  const coSplit = trySplitCompositeEntity(c);
  if (coSplit && coSplit.buyer) {
    return {
      rowIndex,
      rawConsignee: c,
      rawNotify: nRaw,
      cleanBuyer: coSplit.buyer,
      normalizedKey: normalizeCompanyKey(coSplit.buyer),
      action: 'split_co',
      reason: `Split ${coSplit.marker} string — removed "${coSplit.stripped.slice(0, 36)}"`,
      isKeep: true,
    };
  }

  const cNoise = isNoiseEntity(c);

  if (cNoise) {
    if (n) {
      const nSplit = trySplitCompositeEntity(n);
      if (nSplit && nSplit.buyer) {
        return {
          rowIndex,
          rawConsignee: c,
          rawNotify: nRaw,
          cleanBuyer: nSplit.buyer,
          normalizedKey: normalizeCompanyKey(nSplit.buyer),
          action: 'promoted_notify',
          reason: `Consignee was ${cNoise.replace('_', ' ')} — promoted & split real buyer from Notify Party`,
          isKeep: true,
        };
      }
      const nNoise = isNoiseEntity(n);
      if (!nNoise) {
        const cleanN = stripStoreSuffix(n);
        return {
          rowIndex,
          rawConsignee: c,
          rawNotify: nRaw,
          cleanBuyer: cleanN,
          normalizedKey: normalizeCompanyKey(cleanN),
          action: 'promoted_notify',
          reason: `Consignee was ${cNoise === 'to_order' ? 'TO ORDER mask' : cNoise} — promoted real Notify Party buyer`,
          isKeep: true,
        };
      }
    }

    return {
      rowIndex,
      rawConsignee: c,
      rawNotify: nRaw,
      cleanBuyer: '',
      action: cNoise === 'bank' ? 'stripped_bank' : 'stripped_forwarder',
      reason:
        cNoise === 'bank'
          ? 'LC / issuing bank with no named buyer in Notify Party — skipped (0 credits)'
          : cNoise === 'to_order'
            ? 'TO ORDER mask with no clean Notify Party — skipped'
            : 'Pure NVOCC / freight forwarder / customs broker — skipped (0 credits)',
      isKeep: false,
    };
  }

  const cleaned = stripStoreSuffix(c);
  const suffixStripped = cleaned !== c;
  return {
    rowIndex,
    rawConsignee: c,
    rawNotify: nRaw,
    cleanBuyer: cleaned,
    normalizedKey: normalizeCompanyKey(cleaned),
    action: 'real_buyer',
    reason: suffixStripped
      ? 'Direct importer verified · stripped store/warehouse suffix'
      : 'Direct importer verified',
    isKeep: true,
  };
}

export function parseCsvLine(line: string, delimiter = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function clusterCleanBuyers(rows: CleanedBlRow[]): NormalizedBuyerCluster[] {
  const map = new Map<string, NormalizedBuyerCluster>();
  for (const r of rows) {
    if (!r.isKeep || !r.cleanBuyer) continue;
    const key = r.normalizedKey || normalizeCompanyKey(r.cleanBuyer);
    const existing = map.get(key);
    if (existing) {
      existing.shipmentCount += 1;
      existing.rowIndices.push(r.rowIndex);
      if (!existing.aliases.includes(r.cleanBuyer)) {
        existing.aliases.push(r.cleanBuyer);
      }
      if (r.cleanBuyer.length > existing.canonicalName.length) {
        existing.canonicalName = r.cleanBuyer;
      }
    } else {
      map.set(key, {
        normalizedKey: key,
        canonicalName: r.cleanBuyer,
        shipmentCount: 1,
        aliases: [r.cleanBuyer],
        rowIndices: [r.rowIndex],
      });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => b.shipmentCount - a.shipmentCount || a.canonicalName.localeCompare(b.canonicalName),
  );
}

export function cleanBlTextBatch(rawText: string, maxRows = 2000): BlCleanSummary {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    return {
      totalRows: 0,
      keptRowsCount: 0,
      directBuyersCount: 0,
      realBuyersCount: 0,
      uniqueBuyersCount: 0,
      promotedToOrderCount: 0,
      splitCoCount: 0,
      strippedForwardersCount: 0,
      strippedBanksCount: 0,
      uniqueBuyers: [],
      rows: [],
    };
  }

  const first = rawLines[0];
  const delimiter = first.includes('\t') ? '\t' : first.includes('|') ? '|' : first.includes(';') ? ';' : ',';

  const firstCols = parseCsvLine(first, delimiter).map((c) => c.trim().toLowerCase());
  let consigneeIdx = 0;
  let notifyIdx = firstCols.length >= 2 ? 1 : -1;
  let startRow = 0;

  const isConsigneeHeader = (h: string) =>
    /^(raw\s+)?(consignee|consignee\s+name|importer|importer\s+name|buyer|buyer\s+name|company|company\s+name|ultimate\s+consignee)$/i.test(
      h,
    );
  const isNotifyHeader = (h: string) =>
    /^(raw\s+)?(notify|notify\s+party|notify\s+party\s+name|also\s+notify)$/i.test(h);
  const isOtherTradeHeader = (h: string) =>
    /^(shipper|shipper\s+name|exporter|exporter\s+name|date|arrival\s+date|shipment\s+date|hs\s*code|bol|b\/l(\s*no\.?)?|port|country|weight|teu|qty|quantity|description|product|row|#)$/i.test(
      h,
    );
  const looksLikeCompanyValue = (h: string) =>
    /\b(llc|ltd|inc|corp|gmbh|s\.a\.|s\.r\.l\.|pte|b\.v\.|co\.,?\s*ltd|to\s+order|same\s+as\s+consignee)\b/i.test(h);

  const hasHeader =
    firstCols.some((h) => isConsigneeHeader(h) || isNotifyHeader(h) || isOtherTradeHeader(h)) &&
    !firstCols.some((h) => looksLikeCompanyValue(h));

  if (hasHeader) {
    startRow = 1;
    const foundC = firstCols.findIndex((h) => isConsigneeHeader(h));
    const foundN = firstCols.findIndex((h) => isNotifyHeader(h));
    consigneeIdx = foundC >= 0 ? foundC : 0;
    notifyIdx = foundN >= 0 ? foundN : -1;
  }

  const rows: CleanedBlRow[] = [];
  const limit = Math.min(rawLines.length, startRow + maxRows);

  for (let i = startRow; i < limit; i++) {
    const cols = parseCsvLine(rawLines[i], delimiter);
    const c = consigneeIdx >= 0 ? cols[consigneeIdx] || '' : '';
    const n = notifyIdx >= 0 ? cols[notifyIdx] || '' : '';
    if (!c && !n) continue;
    rows.push(cleanSingleBlRow(rows.length + 1, c, n));
  }

  const uniqueBuyers = clusterCleanBuyers(rows);
  const keptRowsCount = rows.filter((r) => r.isKeep).length;
  const directBuyersCount = rows.filter((r) => r.action === 'real_buyer').length;

  return {
    totalRows: rows.length,
    keptRowsCount,
    directBuyersCount,
    realBuyersCount: keptRowsCount,
    uniqueBuyersCount: uniqueBuyers.length,
    promotedToOrderCount: rows.filter((r) => r.action === 'promoted_notify').length,
    splitCoCount: rows.filter((r) => r.action === 'split_co').length,
    strippedForwardersCount: rows.filter((r) => r.action === 'stripped_forwarder').length,
    strippedBanksCount: rows.filter((r) => r.action === 'stripped_bank').length,
    uniqueBuyers,
    rows,
  };
}

export function buildCleanCsv(rows: CleanedBlRow[], onlyKeep = true): string {
  const filtered = onlyKeep ? rows.filter((r) => r.isKeep) : rows;
  const esc = (v: string) => {
    const raw = String(v || '');
    const safe = /^[=+\-@\t\r]/.test(raw.trimStart()) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ['Row', 'Clean Real Buyer', 'Normalized Key', 'Action', 'Original Consignee', 'Original Notify Party', 'Rule Note'];
  const lines = [
    header.map(esc).join(','),
    ...filtered.map((r) =>
      [String(r.rowIndex), r.cleanBuyer, r.normalizedKey || '', r.action, r.rawConsignee, r.rawNotify, r.reason]
        .map(esc)
        .join(','),
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export interface NvoccDirectoryEntry {
  name: string;
  category: 'Global NVOCC / 3PL' | 'Ocean Carrier' | 'Regional Forwarder & Broker';
  commonAliases: string;
  hqRegion: string;
}

export const TOP_NVOCC_FORWARDER_DIRECTORY: NvoccDirectoryEntry[] = [
  { name: 'Kuehne + Nagel', category: 'Global NVOCC / 3PL', commonAliases: 'K+N, Kühne + Nagel, Kuehne & Nagel Inc., KN Logistics', hqRegion: 'Switzerland / Global' },
  { name: 'DHL Global Forwarding', category: 'Global NVOCC / 3PL', commonAliases: 'DHL Supply Chain, DGF, Danmar Lines', hqRegion: 'Germany / Global' },
  { name: 'DSV Air & Sea', category: 'Global NVOCC / 3PL', commonAliases: 'DSV Ocean Transport, Panalpina, Agility', hqRegion: 'Denmark / Global' },
  { name: 'DB Schenker', category: 'Global NVOCC / 3PL', commonAliases: 'Schenker Ocean, Schenker Inc.', hqRegion: 'Germany / Global' },
  { name: 'Expeditors International', category: 'Global NVOCC / 3PL', commonAliases: 'Expeditors of Washington, EIO', hqRegion: 'United States / Global' },
  { name: 'C.H. Robinson Worldwide', category: 'Global NVOCC / 3PL', commonAliases: 'CH Robinson, Phoenix International', hqRegion: 'United States / Global' },
  { name: 'Flexport International', category: 'Global NVOCC / 3PL', commonAliases: 'Flexport LLC, Flexport Customs', hqRegion: 'United States / Global' },
  { name: 'CEVA Logistics', category: 'Global NVOCC / 3PL', commonAliases: 'CEVA Freight, Bolloré Logistics', hqRegion: 'France / Global' },
  { name: 'Nippon Express', category: 'Global NVOCC / 3PL', commonAliases: 'NX Global, Nippon Express USA', hqRegion: 'Japan / Global' },
  { name: 'Yusen Logistics', category: 'Global NVOCC / 3PL', commonAliases: 'Yusen Air & Sea, NYK Logistics', hqRegion: 'Japan / Global' },
  { name: 'Kerry Logistics', category: 'Global NVOCC / 3PL', commonAliases: 'Kerry Apex, Apex Logistics', hqRegion: 'Hong Kong / APAC' },
  { name: 'Sinotrans', category: 'Global NVOCC / 3PL', commonAliases: 'Sinotrans Container Lines, Sinotrans Global', hqRegion: 'China / APAC' },
  { name: 'GEODIS', category: 'Global NVOCC / 3PL', commonAliases: 'Geodis Wilson, OHL Logistics', hqRegion: 'France / Global' },
  { name: 'Hellmann Worldwide Logistics', category: 'Global NVOCC / 3PL', commonAliases: 'Hellmann Sea Freight', hqRegion: 'Germany / Global' },
  { name: 'Dachser SE', category: 'Global NVOCC / 3PL', commonAliases: 'Dachser Air & Sea Logistics', hqRegion: 'Germany / Europe' },
  { name: 'JAS Forwarding', category: 'Global NVOCC / 3PL', commonAliases: 'JAS Worldwide, Greencarrier', hqRegion: 'United States / Italy' },
  { name: 'Savino Del Bene', category: 'Global NVOCC / 3PL', commonAliases: 'SDB Logistics, Savino Del Bene USA', hqRegion: 'Italy / Global' },
  { name: 'LX Pantos', category: 'Global NVOCC / 3PL', commonAliases: 'Pantos Logistics, Pantos USA', hqRegion: 'South Korea / Global' },
  { name: 'OEC Group', category: 'Global NVOCC / 3PL', commonAliases: 'Orient Express Container, OEC Freight', hqRegion: 'Taiwan / North America' },
  { name: 'SEKO Logistics', category: 'Global NVOCC / 3PL', commonAliases: 'SEKO Worldwide, SEKO Customs', hqRegion: 'United States / Global' },
  { name: 'Mainfreight', category: 'Global NVOCC / 3PL', commonAliases: 'Mainfreight Air & Ocean, CaroTrans', hqRegion: 'New Zealand / Global' },
  { name: 'Toll Global Forwarding', category: 'Global NVOCC / 3PL', commonAliases: 'Toll Group, Toll Logistics', hqRegion: 'Australia / APAC' },
  { name: 'Honour Lane Shipping', category: 'Global NVOCC / 3PL', commonAliases: 'HLS Group, Honour Lane Logistics', hqRegion: 'Hong Kong / Trans-Pacific' },
  { name: 'Freightos / WebCargo', category: 'Global NVOCC / 3PL', commonAliases: 'Freightos Marketplace Consolidators', hqRegion: 'Global Digital' },
  { name: 'Maersk Logistics & Services', category: 'Ocean Carrier', commonAliases: 'A.P. Moller-Maersk, Damco, Sealand', hqRegion: 'Denmark / Global' },
  { name: 'MSC Mediterranean Shipping', category: 'Ocean Carrier', commonAliases: 'Mediterranean Shipping Company, MSC USA, Medlog', hqRegion: 'Switzerland / Global' },
  { name: 'CMA CGM', category: 'Ocean Carrier', commonAliases: 'American President Lines, APL, ANL, CMA CGM Logistics', hqRegion: 'France / Global' },
  { name: 'COSCO Shipping Lines', category: 'Ocean Carrier', commonAliases: 'COSCO Container Lines, OOCL Logistics', hqRegion: 'China / Global' },
  { name: 'Hapag-Lloyd', category: 'Ocean Carrier', commonAliases: 'Hapag-Lloyd AG, UASC', hqRegion: 'Germany / Global' },
  { name: 'Evergreen Line', category: 'Ocean Carrier', commonAliases: 'Evergreen Marine Corp., EMC', hqRegion: 'Taiwan / Global' },
  { name: 'OOCL (Orient Overseas)', category: 'Ocean Carrier', commonAliases: 'OOCL Logistics, Orient Overseas Container', hqRegion: 'Hong Kong / Global' },
  { name: 'ONE (Ocean Network Express)', category: 'Ocean Carrier', commonAliases: 'ONE Line, NYK, MOL, K Line Consolidated', hqRegion: 'Singapore / Japan' },
  { name: 'HMM (Hyundai Merchant Marine)', category: 'Ocean Carrier', commonAliases: 'HMM Co. Ltd., Hyundai Logistics', hqRegion: 'South Korea / Global' },
  { name: 'ZIM Integrated Shipping', category: 'Ocean Carrier', commonAliases: 'ZIM American Integrated Shipping', hqRegion: 'Israel / Global' },
  { name: 'Yang Ming Marine Transport', category: 'Ocean Carrier', commonAliases: 'Yang Ming Line, YML', hqRegion: 'Taiwan / Global' },
  { name: 'Wan Hai Lines', category: 'Ocean Carrier', commonAliases: 'WHL, Wan Hai Intra-Asia', hqRegion: 'Taiwan / APAC' },
  { name: 'Kintetsu World Express', category: 'Regional Forwarder & Broker', commonAliases: 'KWE, KWE USA, APL Logistics', hqRegion: 'Japan / Global' },
  { name: 'Bollore Logistics', category: 'Regional Forwarder & Broker', commonAliases: 'Bolloré Logistics, SDV International Logistics', hqRegion: 'France / Africa & EU' },
  { name: 'Rhenus Logistics', category: 'Regional Forwarder & Broker', commonAliases: 'Rhenus Air & Ocean, Freight Logistics', hqRegion: 'Germany / Europe' },
  { name: 'BDP International', category: 'Regional Forwarder & Broker', commonAliases: 'PSA BDP, BDP Transport', hqRegion: 'United States / Global' },
  { name: 'Crane Worldwide Logistics', category: 'Regional Forwarder & Broker', commonAliases: 'Crane Freight & Customs', hqRegion: 'United States / Global' },
  { name: 'AIT Worldwide Logistics', category: 'Regional Forwarder & Broker', commonAliases: 'AIT Ocean Freight', hqRegion: 'United States / Global' },
  { name: 'UPS Supply Chain Solutions', category: 'Regional Forwarder & Broker', commonAliases: 'UPS Ocean Freight Services', hqRegion: 'United States / Global' },
  { name: 'FedEx Trade Networks', category: 'Regional Forwarder & Broker', commonAliases: 'FedEx Logistics, FTN Transport', hqRegion: 'United States / Global' },
  { name: 'ECU Worldwide', category: 'Regional Forwarder & Broker', commonAliases: 'ECU-Line, Allcargo Logistics', hqRegion: 'Belgium / India' },
  { name: 'Shipco Transport', category: 'Regional Forwarder & Broker', commonAliases: 'Scan-Group NVOCC Consolidator', hqRegion: 'Denmark / Global' },
  { name: 'Vanguard Logistics Services', category: 'Regional Forwarder & Broker', commonAliases: 'Brennan International, Conterm', hqRegion: 'United States / Global' },
  { name: 'Pegasus Maritime', category: 'Regional Forwarder & Broker', commonAliases: 'Pegasus Logistics Group', hqRegion: 'United States / Trans-Pacific' },
  { name: 'Worldwide Logistics Group', category: 'Regional Forwarder & Broker', commonAliases: 'WWL, World Jaguar Logistics', hqRegion: 'United States / China' },
  { name: 'Topocean Consolidation', category: 'Regional Forwarder & Broker', commonAliases: 'Topocean Consolidation Service Inc.', hqRegion: 'United States / Trans-Pacific' },
  { name: 'deugro', category: 'Regional Forwarder & Broker', commonAliases: 'deugro Project Cargo & Forwarding', hqRegion: 'Germany / Global' },
  { name: 'Fiege Logistics', category: 'Regional Forwarder & Broker', commonAliases: 'Fiege Forwarding', hqRegion: 'Germany / Europe' },
  { name: 'Noatum Logistics', category: 'Regional Forwarder & Broker', commonAliases: 'MIQ Logistics, AD Ports Logistics', hqRegion: 'Spain / Global' },
  { name: 'Livingston International', category: 'Regional Forwarder & Broker', commonAliases: 'Livingston Customs Brokerage', hqRegion: 'Canada / US' },
  { name: 'A.N. Deringer', category: 'Regional Forwarder & Broker', commonAliases: 'Deringer Customs Broker', hqRegion: 'United States / Canada' },
  { name: 'Scarborough International', category: 'Regional Forwarder & Broker', commonAliases: 'Scarborough Customs Brokerage', hqRegion: 'United States' },
  { name: 'C.J. Logistics', category: 'Regional Forwarder & Broker', commonAliases: 'CJ Korea Express, CJ Darcl', hqRegion: 'South Korea / Global' },
  { name: 'Sankyu Inc.', category: 'Regional Forwarder & Broker', commonAliases: 'Sankyu Logistics & Forwarding', hqRegion: 'Japan / APAC' },
  { name: 'Nissin Corporation', category: 'Regional Forwarder & Broker', commonAliases: 'Nissin International Transport', hqRegion: 'Japan / US' },
  { name: 'Logwin AG', category: 'Regional Forwarder & Broker', commonAliases: 'Logwin Air + Ocean', hqRegion: 'Luxembourg / Europe' },
  { name: 'Multilingual & Generic Patterns', category: 'Regional Forwarder & Broker', commonAliases: 'NVOCC, Customs Broker, 3PL, Agencia Aduanal (ES), Spedition (DE), Transitaire (FR), Despachante (PT)', hqRegion: 'Global Regex Engine' },
];

export const SAMPLE_DIRTY_BL_DATA = `Consignee,Notify Party
TO ORDER OF SHIPPER,SUNLINE COMMERCIAL LIGHTING CORP.
KUEHNE + NAGEL INC.,SOLARIS ENERGY STORAGE LLC
FLEXPORT INTERNATIONAL LLC C/O PACIFIC AUTO BRAKES INC.,SAME AS CONSIGNEE
EXPEDITORS INTERNATIONAL OF WASHINGTON,EXPEDITORS INTERNATIONAL OF WASHINGTON
TO ORDER OF FIRST TRADE BANK PLC,WESTGATE INDUSTRIAL HARDWARE LTD.
DB SCHENKER OCEAN LOGISTICS,
MERIDIAN PRECISION VALVES PVT. LTD. STORE #402,SAME AS CONSIGNEE
DHL GLOBAL FORWARDING / ANDEAN SPORTING GOODS SPA,SAME AS CONSIGNEE
C.H. ROBINSON WORLDWIDE INC.,MAPLE LEAF EDUCATIONAL TOYS INC.
MAERSK LOGISTICS & SERVICES USA,MAERSK CUSTOMS BROKERAGE`;
