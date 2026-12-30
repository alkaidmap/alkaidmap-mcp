/**
 * 4 层零成本邮箱风控分类引擎（前后端通用）
 * 1. 格式校验 + 一次性/临时邮箱黑名单硬拦（前端即时拦截 + 后端强校验）
 * 2. 全球主流个人免费邮箱识别（允许注册，但不触发企业域首单 +100 点加赠）
 * 3. 企业域名实时深度体检（后端调用 Cloudflare DoH 查 MX + RDAP 查域名注册年龄 ≥90 天）
 * 4. 共创会员阶梯折扣计算（1–50: 50% OFF | 51–100: 40% OFF | 101–200: 30% OFF | 201+: 15% OFF）
 */

export type StaticEmailCategory = 'invalid' | 'disposable' | 'personal' | 'corporate';

export type VerifiedEmailTier =
  | 'corporate_verified'
  | 'corporate_new_domain'
  | 'corporate_domain_claimed'
  | 'personal';

export type EmailRoleType = 'procurement' | 'generic_inbox' | 'system_noreply' | null;

export interface StaticEmailClassification {
  category: StaticEmailCategory;
  normalizedEmail: string;
  domain: string;
  reason?: string;
  isRoleBased?: boolean;
  roleType?: EmailRoleType;
  typoDetected?: boolean;
  suggestedDomain?: string;
  suggestedEmail?: string;
}

export interface EmailBatchCleanSummary {
  totalInput: number;
  uniqueCount: number;
  corporateDirect: string[];
  corporateProcurement: string[];
  corporateGenericRole: string[];
  personal: string[];
  typoSuspected: Array<{ email: string; suggested: string }>;
  disposable: string[];
  systemNoreply: string[];
  invalid: string[];
}

export interface LiveEmailVerificationResult {
  allowed: boolean;
  normalizedEmail: string;
  domain: string;
  emailTier?: VerifiedEmailTier;
  bonusCreditsOnFirstOrder: number;
  domainAgeDays?: number | null;
  hasMx?: boolean;
  error?: string;
  note?: string;
}

export interface FoundingTierInfo {
  seatNumber: number;
  tierCode: 'tier_1' | 'tier_2' | 'tier_3' | 'waitlist';
  tierLabel: string;
  discountPercent: number;
  badge: string;
}

export const EMAIL_REGEX = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

/** 常见双段公共后缀（用于将三级/多级子域名归一化为可注册根域 eTLD+1，防止子域名绕过 RDAP 90 天与同企限领 1 次） */
const MULTI_PART_TLDS = new Set<string>([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au',
  'co.nz', 'net.nz', 'org.nz',
  'com.br', 'net.br', 'org.br', 'ind.br', 'com.mx', 'org.mx',
  'com.ar', 'com.co', 'com.pe', 'com.cl', 'com.ec', 'com.ve',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'com.hk', 'com.tw', 'org.tw',
  'co.jp', 'ne.jp', 'or.jp', 'go.jp', 'co.kr', 'or.kr',
  'com.sg', 'com.my', 'com.vn', 'com.ph', 'com.th', 'co.th', 'co.id', 'or.id',
  'co.in', 'net.in', 'org.in', 'firm.in', 'com.tr', 'com.eg', 'co.za', 'co.ke', 'com.ng',
  'com.sa', 'com.ae', 'com.pk', 'com.bd', 'com.ua', 'com.pl', 'com.es', 'com.pt',
]);

/** 免费静态托管/公共子域平台（有 A/MX 解析但不代表独立企业域，不得领取 +100 企业首单加赠） */
const PUBLIC_HOSTING_DOMAINS = new Set<string>([
  'github.io', 'pages.dev', 'workers.dev', 'vercel.app', 'netlify.app',
  'web.app', 'firebaseapp.com', 'herokuapp.com', 'onrender.com', 'fly.dev',
  'railway.app', 'surge.sh', 'blogspot.com', 'wordpress.com', 'wixsite.com',
  'webflow.io', 'notion.site', 'duckdns.org', 'ddns.net', 'no-ip.org', 'eu.org',
]);

/**
 * 将邮箱域名归一化为可注册根域（eTLD+1）：
 * 例：mail.us.acme-corp.co.uk -> acme-corp.co.uk；m1.newspam.com -> newspam.com
 */
export function extractRegistrableDomain(rawDomain: string): string {
  const clean = rawDomain.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return `${parts[parts.length - 3]}.${lastTwo}`;
  }
  return lastTwo;
}

/** 高频一次性/临时邮箱域名黑名单（含主流抛弃型中继） */
const DISPOSABLE_DOMAINS = new Set<string>([
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '10minemail.com',
  '20minutemail.com',
  '33mail.com',
  'anonaddy.me',
  'anonbox.net',
  'binkmail.com',
  'bobmail.info',
  'burnermail.io',
  'byom.de',
  'chammy.info',
  'crazymailing.com',
  'deadaddress.com',
  'discard.email',
  'discardmail.com',
  'disposableaddress.com',
  'disposableemailaddresses.com',
  'dispostable.com',
  'dodgeit.com',
  'dodgit.com',
  'dontreg.com',
  'dropmail.me',
  'duck.com',
  'e4ward.com',
  'emailondeck.com',
  'emailtemporario.com.br',
  'ephemail.net',
  'fakemail.net',
  'fakeinbox.com',
  'fakemailgenerator.com',
  'fastacura.com',
  'filzmail.com',
  'getairmail.com',
  'getnada.com',
  'getonemail.com',
  'gishpuppy.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'hidemail.de',
  'ieh-mail.de',
  'inboxalias.com',
  'inboxbear.com',
  'inboxkitten.com',
  'incognitomail.org',
  'instant-mail.de',
  'jetable.org',
  'koszmail.pl',
  'kurzepost.de',
  'letthemeatspam.com',
  'mail-temporaire.fr',
  'mail.tm',
  'mailcatch.com',
  'maildrop.cc',
  'mailexpire.com',
  'mailforspam.com',
  'mailfreeonline.com',
  'mailin8r.com',
  'mailinater.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'mailinator2.com',
  'mailismagic.com',
  'mailmetrash.com',
  'mailmoat.com',
  'mailnesia.com',
  'mailnull.com',
  'mailsac.com',
  'mailshell.com',
  'mailsiphon.com',
  'mailtemp.info',
  'mailtothis.com',
  'mailzilla.com',
  'meltmail.com',
  'mintemail.com',
  'moakt.com',
  'moakt.ws',
  'mohmal.com',
  'mt2014.com',
  'my10minutemail.com',
  'mytemp.email',
  'mytrashmail.com',
  'nada.email',
  'nada.ltd',
  'nepwk.com',
  'no-spam.ws',
  'nobulk.com',
  'noclickemail.com',
  'nogmailspam.info',
  'nomail.xl.cx',
  'nomail2me.com',
  'nospam.ze.tc',
  'nospam4.us',
  'nospamfor.us',
  'nowmymail.com',
  'objectmail.com',
  'obobbo.com',
  'oneoffemail.com',
  'onewaymail.com',
  'opayq.com',
  'otherinbox.com',
  'ourklips.com',
  'outlawspam.com',
  'ovpn.to',
  'owlpic.com',
  'pokemail.net',
  'proxymail.eu',
  'putthisinyourspamdatabase.com',
  'quickinbox.com',
  'rcpt.at',
  'reallymymail.com',
  'recode.me',
  'recursor.net',
  'rppkn.com',
  'rtrtr.com',
  's0ny.net',
  'safe-mail.net',
  'safersignup.de',
  'safetymail.info',
  'sandelf.de',
  'saynotospams.com',
  'selfdestructingmail.com',
  'sendspamhere.com',
  'sharklasers.com',
  'shieldedmail.com',
  'shiftmail.com',
  'shortmail.net',
  'sibmail.com',
  'simplelogin.co',
  'simplelogin.com',
  'skeefmail.com',
  'slaskpost.se',
  'slopsbox.com',
  'smellfear.com',
  'snakemail.com',
  'sneakemail.com',
  'sogetthis.com',
  'soodonims.com',
  'spam.la',
  'spam4.me',
  'spamavert.com',
  'spambob.com',
  'spambog.com',
  'spambog.de',
  'spambog.ru',
  'spambox.us',
  'spamcannon.com',
  'spamcannon.net',
  'spamcon.org',
  'spamcorptastic.com',
  'spamcowboy.com',
  'spamday.com',
  'spamex.com',
  'spamfree24.org',
  'spamgourmet.com',
  'spamherelots.com',
  'spamhereplease.com',
  'spamhole.com',
  'spaml.com',
  'spammotel.com',
  'spamobox.com',
  'spamspot.com',
  'spamthis.co.uk',
  'spamtroll.net',
  'superrito.com',
  'suremail.info',
  'teleworm.us',
  'temp-mail.io',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempalias.com',
  'tempe-mail.com',
  'tempemail.biz',
  'tempemail.com',
  'tempemail.net',
  'tempinbox.co.uk',
  'tempinbox.com',
  'tempmail.de',
  'tempmail.eu',
  'tempmail.it',
  'tempmail.net',
  'tempmail.org',
  'tempmail.plus',
  'tempmail.us',
  'tempmail2.com',
  'tempmailer.com',
  'tempmailo.com',
  'tempomail.fr',
  'temporarily.de',
  'temporarioemail.com.br',
  'temporaryemail.net',
  'temporaryforwarding.com',
  'temporaryinbox.com',
  'thanksnospam.info',
  'thisisnotmyrealemail.com',
  'throwawayemailaddress.com',
  'throwawaymail.com',
  'tilien.com',
  'tmail.ws',
  'tmailinator.com',
  'tmpmail.net',
  'tmpmail.org',
  'tradermail.info',
  'trash-amil.com',
  'trash-mail.at',
  'trash-mail.com',
  'trash-mail.de',
  'trash2009.com',
  'trashemail.de',
  'trashmail.at',
  'trashmail.com',
  'trashmail.de',
  'trashmail.me',
  'trashmail.net',
  'trashmail.org',
  'trashmail.ws',
  'trashymail.com',
  'trbvm.com',
  'turual.com',
  'twinmail.de',
  'tyldd.com',
  'uggsrock.com',
  'upliftnow.com',
  'uplipht.com',
  'venompen.com',
  'veryrealemail.com',
  'viditag.com',
  'viewcastmedia.com',
  'webm4il.info',
  'wegwerfadresse.de',
  'wegwerfemail.com',
  'wegwerfemail.de',
  'wegwerfmail.de',
  'wegwerfmail.net',
  'wegwerfmail.org',
  'wh4f.org',
  'whyspam.me',
  'willselfdestruct.com',
  'winemaven.info',
  'wronghead.com',
  'wuzup.net',
  'wuzupmail.net',
  'wwwnew.eu',
  'xagloo.com',
  'xemaps.com',
  'xents.com',
  'xmaily.com',
  'xoxy.net',
  'yapped.net',
  'yep.it',
  'yogamaven.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'yuurok.com',
  'zehnminutenmail.de',
  'zippymail.info',
  'zoaxe.com',
  'zoemail.org',
]);

/** 一次性邮箱常见关键词特征（用于匹配冷门变体域与 MX 主机名） */
const DISPOSABLE_KEYWORDS = [
  'tempmail',
  'temp-mail',
  '10minute',
  'guerrilla',
  'mailinator',
  'throwaway',
  'trashmail',
  'yopmail',
  'sharklasers',
  'burnermail',
  'dispostable',
  'fakeinbox',
  'mohmal',
  'maildrop.cc',
  'wegwerf',
];

/** 全球主流个人免费邮箱域名（允许注册，但不触发企业域首单 +100 点加赠） */
const PERSONAL_DOMAINS = new Set<string>([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'hotmail.co.uk',
  'hotmail.fr',
  'hotmail.de',
  'hotmail.es',
  'hotmail.it',
  'live.com',
  'live.co.uk',
  'live.cn',
  'msn.com',
  'yahoo.com',
  'yahoo.co.uk',
  'yahoo.co.jp',
  'yahoo.fr',
  'yahoo.de',
  'yahoo.ca',
  'yahoo.com.au',
  'yahoo.com.br',
  'yahoo.com.tw',
  'yahoo.com.hk',
  'ymail.com',
  'rocketmail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'protonmail.ch',
  'pm.me',
  'aol.com',
  'zoho.com',
  'zohomail.com',
  'gmx.com',
  'gmx.de',
  'gmx.net',
  'web.de',
  't-online.de',
  'mail.com',
  'fastmail.com',
  'tutanota.com',
  'tuta.io',
  'hey.com',
  'yandex.com',
  'yandex.ru',
  'ya.ru',
  'mail.ru',
  'bk.ru',
  'inbox.ru',
  'list.ru',
  'rambler.ru',
  'qq.com',
  'vip.qq.com',
  'foxmail.com',
  '163.com',
  '126.com',
  'yeah.net',
  'sina.com',
  'sina.cn',
  'sohu.com',
  'aliyun.com',
  '139.com',
  '189.cn',
  'naver.com',
  'daum.net',
  'hanmail.net',
  'nate.com',
  'orange.fr',
  'wanadoo.fr',
  'free.fr',
  'sfr.fr',
  'laposte.net',
  'libero.it',
  'virgilio.it',
  'alice.it',
  'seznam.cz',
  'wp.pl',
  'onet.pl',
  'o2.pl',
  'interia.pl',
  'uol.com.br',
  'bol.com.br',
  'terra.com.br',
  'ig.com.br',
  'rediffmail.com',
  'btinternet.com',
  'sky.com',
  'virginmedia.com',
  'comcast.net',
  'verizon.net',
  'att.net',
  'sbcglobal.net',
  'bellsouth.net',
  'cox.net',
  'charter.net',
]);

function isDisposableDomain(domain: string): boolean {
  if (DISPOSABLE_DOMAINS.has(domain)) return true;
  // 匹配子域名（如 sub.mailinator.com）
  const parts = domain.split('.');
  if (parts.length > 2) {
    const parent = parts.slice(-2).join('.');
    if (DISPOSABLE_DOMAINS.has(parent)) return true;
  }
  return DISPOSABLE_KEYWORDS.some((kw) => domain.includes(kw));
}

/** 高频个人/主流邮箱域名常见拼写错误映射（防止把 gmial.com 误判为有效企业域） */
const COMMON_DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.om': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotamil.com': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.co': 'outlook.com',
  'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'iclod.com': 'icloud.com',
  'icloud.co': 'icloud.com',
  'protonmial.com': 'protonmail.com',
  'qq.co': 'qq.com',
  '163.co': '163.com',
  'foxmial.com': 'foxmail.com',
  'live.co': 'live.com',
};

/** 采购/外贸高价值职能邮箱前缀（适合开发信切入） */
const PROCUREMENT_ROLE_PREFIXES = new Set<string>([
  'procurement', 'purchasing', 'purchase', 'buyer', 'buying', 'sourcing',
  'import', 'imports', 'supplychain', 'supply', 'vendor', 'vendors', 'merchandising', 'rfq',
]);

/** 普通公共前台邮箱前缀（非决策人直达邮，回复率偏低） */
const GENERIC_ROLE_PREFIXES = new Set<string>([
  'info', 'sales', 'contact', 'hello', 'hi', 'support', 'help', 'service', 'services',
  'office', 'admin', 'administrator', 'enquiries', 'enquiry', 'inquiry', 'inquiries',
  'marketing', 'media', 'press', 'pr', 'hr', 'jobs', 'careers', 'billing', 'accounts',
  'accounting', 'finance', 'legal', 'compliance', 'team', 'general', 'mail', 'customercare',
]);

/** 系统自动/禁发邮箱前缀（发开发信必触发退信或垃圾邮件举报） */
const SYSTEM_NOREPLY_PREFIXES = new Set<string>([
  'noreply', 'no-reply', 'no_reply', 'donotreply', 'do-not-reply', 'do_not_reply',
  'mailer-daemon', 'postmaster', 'hostmaster', 'webmaster', 'abuse', 'spam', 'bounce', 'bounces', 'root',
]);

export function detectEmailRole(localPart: string): { isRoleBased: boolean; roleType: EmailRoleType } {
  const clean = localPart.toLowerCase().split('+')[0].replace(/\.+$/, '');
  if (
    SYSTEM_NOREPLY_PREFIXES.has(clean) ||
    /^(no[_-]?reply|do[_-]?not[_-]?reply|mailer[_-]?daemon|bounces?|postmaster)([._-].*)?$/.test(clean)
  ) {
    return { isRoleBased: true, roleType: 'system_noreply' };
  }
  if (PROCUREMENT_ROLE_PREFIXES.has(clean)) return { isRoleBased: true, roleType: 'procurement' };
  if (GENERIC_ROLE_PREFIXES.has(clean)) return { isRoleBased: true, roleType: 'generic_inbox' };

  // 支持常见分隔符变体（如 procurement.us@ / buyer-1@ / sales_eu@）
  const firstSegment = clean.split(/[._-]/)[0] || '';
  if (firstSegment && firstSegment !== clean) {
    if (SYSTEM_NOREPLY_PREFIXES.has(firstSegment)) return { isRoleBased: true, roleType: 'system_noreply' };
    if (PROCUREMENT_ROLE_PREFIXES.has(firstSegment)) return { isRoleBased: true, roleType: 'procurement' };
    if (GENERIC_ROLE_PREFIXES.has(firstSegment)) return { isRoleBased: true, roleType: 'generic_inbox' };
  }

  return { isRoleBased: false, roleType: null };
}

/**
 * 同步静态分类（前后端与 MCP 皆可毫秒级调用）
 */
export function classifyEmailStatic(rawEmail: string): StaticEmailClassification {
  const normalizedEmail = String(rawEmail || '').trim().toLowerCase();
  if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
    return {
      category: 'invalid',
      normalizedEmail,
      domain: '',
      reason: 'Please enter a valid email address (standard characters only, max 254 chars).',
    };
  }

  const [localPart = '', rawDomain = ''] = normalizedEmail.split('@');
  if (!rawDomain || rawDomain.includes('..') || rawDomain.startsWith('-') || rawDomain.endsWith('-')) {
    return {
      category: 'invalid',
      normalizedEmail,
      domain: rawDomain,
      reason: 'Please enter a valid email domain.',
    };
  }

  const role = detectEmailRole(localPart);

  // 统一归一化到可注册根域（eTLD+1），防子域名绕过错拼表/黑名单/个人邮/RDAP 90天与同企限领 1 次
  const domain = extractRegistrableDomain(rawDomain);

  // 常见拼写错误拦截（同时查完整域与根域，防止 sub.gmial.com 绕过）
  const suggestedDomain = COMMON_DOMAIN_TYPOS[rawDomain] || COMMON_DOMAIN_TYPOS[domain];
  if (suggestedDomain) {
    const suggestedEmail = `${localPart}@${suggestedDomain}`;
    return {
      category: 'invalid',
      normalizedEmail,
      domain: rawDomain,
      typoDetected: true,
      suggestedDomain,
      suggestedEmail,
      isRoleBased: role.isRoleBased,
      roleType: role.roleType,
      reason: `Possible domain typo detected ("${rawDomain}"). Did you mean "${suggestedEmail}"?`,
    };
  }

  if (isDisposableDomain(rawDomain) || isDisposableDomain(domain)) {
    return {
      category: 'disposable',
      normalizedEmail,
      domain,
      isRoleBased: role.isRoleBased,
      roleType: role.roleType,
      reason: 'Disposable or temporary email addresses are not accepted. Please use a permanent personal or company email.',
    };
  }

  if (PERSONAL_DOMAINS.has(rawDomain) || PERSONAL_DOMAINS.has(domain) || PUBLIC_HOSTING_DOMAINS.has(domain)) {
    return {
      category: 'personal',
      normalizedEmail,
      domain,
      isRoleBased: role.isRoleBased,
      roleType: role.roleType,
    };
  }

  return {
    category: 'corporate',
    normalizedEmail,
    domain,
    isRoleBased: role.isRoleBased,
    roleType: role.roleType,
  };
}

/**
 * 批量 B2B 邮箱名单静态预检清洗（零成本、支持去重、角色邮分级、错拼纠错）
 */
export function cleanEmailBatch(rawEmails: string[]): EmailBatchCleanSummary {
  const seen = new Set<string>();
  const summary: EmailBatchCleanSummary = {
    totalInput: rawEmails.length,
    uniqueCount: 0,
    corporateDirect: [],
    corporateProcurement: [],
    corporateGenericRole: [],
    personal: [],
    typoSuspected: [],
    disposable: [],
    systemNoreply: [],
    invalid: [],
  };

  for (const raw of rawEmails) {
    const trimmed = String(raw || '').trim().toLowerCase();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    summary.uniqueCount += 1;

    const res = classifyEmailStatic(trimmed);
    if (res.typoDetected && res.suggestedEmail) {
      summary.typoSuspected.push({ email: res.normalizedEmail, suggested: res.suggestedEmail });
    } else if (res.category === 'invalid') {
      summary.invalid.push(res.normalizedEmail);
    } else if (res.category === 'disposable') {
      summary.disposable.push(res.normalizedEmail);
    } else if (res.roleType === 'system_noreply') {
      summary.systemNoreply.push(res.normalizedEmail);
    } else if (res.category === 'personal') {
      summary.personal.push(res.normalizedEmail);
    } else if (res.roleType === 'procurement') {
      summary.corporateProcurement.push(res.normalizedEmail);
    } else if (res.roleType === 'generic_inbox') {
      summary.corporateGenericRole.push(res.normalizedEmail);
    } else {
      summary.corporateDirect.push(res.normalizedEmail);
    }
  }

  return summary;
}

/**
 * 根据排队席位号计算共创早鸟阶梯
 * 1–50: 50% OFF | 51–100: 40% OFF | 101–200: 30% OFF | 201+: 15% OFF
 */
export function getFoundingTierInfo(seatNumber: number): FoundingTierInfo {
  const safeSeat = Math.max(1, Math.floor(seatNumber));
  if (safeSeat <= 50) {
    return {
      seatNumber: safeSeat,
      tierCode: 'tier_1',
      tierLabel: 'Founding Cohort · Tier 1 (#1–50)',
      discountPercent: 50,
      badge: '50% OFF First Order',
    };
  }
  if (safeSeat <= 100) {
    return {
      seatNumber: safeSeat,
      tierCode: 'tier_2',
      tierLabel: 'Founding Cohort · Tier 2 (#51–100)',
      discountPercent: 40,
      badge: '40% OFF First Order',
    };
  }
  if (safeSeat <= 200) {
    return {
      seatNumber: safeSeat,
      tierCode: 'tier_3',
      tierLabel: 'Founding Cohort · Tier 3 (#101–200)',
      discountPercent: 30,
      badge: '30% OFF First Order',
    };
  }
  return {
    seatNumber: safeSeat,
    tierCode: 'waitlist',
    tierLabel: 'Public Launch Waitlist (#201+)',
    discountPercent: 15,
    badge: '15% OFF Launch Offer',
  };
}

interface DohResponse {
  Status?: number;
  Answer?: Array<{ data?: string }>;
}

async function fetchJsonWithTimeout<T>(url: string, headers: Record<string, string>, timeoutMs: number): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryDohHedged(name: string, type: 'MX' | 'A', timeoutMs = 2500): Promise<DohResponse | null> {
  const cfUrl = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
  const googleUrl = `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`;

  return new Promise<DohResponse | null>((resolve) => {
    let settled = false;
    let googleStarted = false;
    let cfDone = false;
    let googleDone = false;

    const finish = (res: DohResponse | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedgeTimer);
      resolve(res);
    };

    const startGoogle = () => {
      if (googleStarted || settled) return;
      googleStarted = true;
      void fetchJsonWithTimeout<DohResponse>(googleUrl, { Accept: 'application/dns-json' }, timeoutMs).then((gRes) => {
        googleDone = true;
        if (gRes && typeof gRes.Status === 'number') {
          finish(gRes);
        } else if (cfDone) {
          finish(null);
        }
      });
    };

    const hedgeTimer = setTimeout(startGoogle, 650);

    void fetchJsonWithTimeout<DohResponse>(cfUrl, { Accept: 'application/dns-json' }, timeoutMs).then((cfRes) => {
      cfDone = true;
      if (cfRes && typeof cfRes.Status === 'number') {
        finish(cfRes);
      } else if (!googleStarted) {
        startGoogle();
      } else if (googleDone) {
        finish(null);
      }
    });
  });
}

async function fetchRdapAgeDays(rootDomain: string): Promise<number | null> {
  const endpoints: string[] = [];
  if (rootDomain.endsWith('.com')) {
    endpoints.push(`https://rdap.verisign.com/com/v1/domain/${encodeURIComponent(rootDomain)}`);
  } else if (rootDomain.endsWith('.net')) {
    endpoints.push(`https://rdap.verisign.com/net/v1/domain/${encodeURIComponent(rootDomain)}`);
  }
  endpoints.push(`https://rdap.org/domain/${encodeURIComponent(rootDomain)}`);

  for (const url of endpoints) {
    const rdapJson = await fetchJsonWithTimeout<{
      events?: Array<{ eventAction?: string; eventDate?: string }>;
    }>(url, { Accept: 'application/rdap+json, application/json' }, 2500);
    if (!rdapJson?.events) continue;
    const regEvent = rdapJson.events.find((ev) => ev.eventAction === 'registration' && ev.eventDate);
    if (!regEvent?.eventDate) continue;
    const regMs = Date.parse(regEvent.eventDate);
    if (!Number.isNaN(regMs)) {
      return Math.max(0, Math.floor((Date.now() - regMs) / 86_400_000));
    }
  }
  return null;
}

/**
 * 后端实时深度核验（零第三方付费成本）：
 * - 拦截一次性邮箱（含 MX 中继主机名二次拦截）
 * - 验证企业域具备真实收信能力（双源 DoH 错峰竞速查 MX/A 记录）
 * - 通过 Verisign / ICANN RDAP 检查域名年龄（未满 90 天的新域允许注册，但不发放 +100 企业首单加赠）
 */
export async function verifyEmailDomainLive(rawEmail: string): Promise<LiveEmailVerificationResult> {
  const stat = classifyEmailStatic(rawEmail);

  if (stat.category === 'invalid' || stat.category === 'disposable') {
    return {
      allowed: false,
      normalizedEmail: stat.normalizedEmail,
      domain: stat.domain,
      bonusCreditsOnFirstOrder: 0,
      error: stat.reason || 'Invalid or disposable email address.',
    };
  }

  if (stat.category === 'personal') {
    return {
      allowed: true,
      normalizedEmail: stat.normalizedEmail,
      domain: stat.domain,
      emailTier: 'personal',
      bonusCreditsOnFirstOrder: 0,
      note: 'Personal email accepted. Switch to a verified company domain email to unlock +100 Bonus Credits on your first credit pack purchase.',
    };
  }

  const rawMailHost = stat.normalizedEmail.split('@')[1] || stat.domain;

  // 企业域名实时核验：1) 双源 DoH 错峰竞速查实际收信域 MX 记录
  const mxJson = await queryDohHedged(rawMailHost, 'MX', 2500);

  // 剔除 RFC 7505 Null MX（形如 "0 ."）
  const mxHosts = (mxJson?.Answer || [])
    .map((a) => {
      const parts = String(a.data || '').trim().toLowerCase().split(/\s+/);
      const exchange = (parts.length > 1 ? parts[1] : parts[0] || '').replace(/\.$/, '');
      return exchange;
    })
    .filter((ex) => ex.length > 0 && ex !== '.');

  // 二次拦截：自建域把 MX 指向一次性临时邮箱中继（同时匹配关键词与 260+ 完整黑名单根域）
  if (
    mxHosts.some((host) => {
      const mxRoot = extractRegistrableDomain(host);
      return DISPOSABLE_KEYWORDS.some((kw) => host.includes(kw)) || isDisposableDomain(host) || isDisposableDomain(mxRoot);
    })
  ) {
    return {
      allowed: false,
      normalizedEmail: stat.normalizedEmail,
      domain: stat.domain,
      bonusCreditsOnFirstOrder: 0,
      hasMx: true,
      error: 'This email domain routes through a disposable mail relay and cannot be accepted.',
    };
  }

  // 若 DoH 明确返回 NXDOMAIN (Status === 3)，直接拒收不存在的假域名
  if (mxJson && mxJson.Status === 3) {
    return {
      allowed: false,
      normalizedEmail: stat.normalizedEmail,
      domain: stat.domain,
      bonusCreditsOnFirstOrder: 0,
      hasMx: false,
      error: `The email domain "${rawMailHost}" does not exist. Please check for typos.`,
    };
  }

  // 若无有效 MX，再看是否存在 A 记录（部分老企业直接走 A 记录收信）；全无则拒收
  let hasDeliverableRecord = mxHosts.length > 0;
  if (!hasDeliverableRecord && mxJson) {
    const aJson = await queryDohHedged(rawMailHost, 'A', 2000);
    hasDeliverableRecord = Boolean(aJson?.Answer && aJson.Answer.length > 0);
    if (!hasDeliverableRecord && aJson) {
      return {
        allowed: false,
        normalizedEmail: stat.normalizedEmail,
        domain: stat.domain,
        bonusCreditsOnFirstOrder: 0,
        hasMx: false,
        error: `No active mail server (MX) found for "${rawMailHost}". Please use a valid working email.`,
      };
    }
  }

  // 2) RDAP 统一查可注册根域（stat.domain，即 eTLD+1）注册天数（.com/.net 优先直连 Verisign）
  const domainAgeDays = await fetchRdapAgeDays(stat.domain);

  if (domainAgeDays !== null && domainAgeDays < 90) {
    return {
      allowed: true,
      normalizedEmail: stat.normalizedEmail,
      domain: stat.domain,
      emailTier: 'corporate_new_domain',
      bonusCreditsOnFirstOrder: 0,
      domainAgeDays,
      hasMx: hasDeliverableRecord,
      note: 'Founding discount locked! Note: domains registered under 90 days do not qualify for the +100 Bonus Credits on first purchase.',
    };
  }

  return {
    allowed: true,
    normalizedEmail: stat.normalizedEmail,
    domain: stat.domain,
    emailTier: 'corporate_verified',
    bonusCreditsOnFirstOrder: 100,
    domainAgeDays,
    hasMx: hasDeliverableRecord,
    note: 'Verified work domain! +100 Bonus Credits will be automatically added upon your first credit pack purchase.',
  };
}
