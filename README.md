# alkaidmap-mcp

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25785376.svg)](https://doi.org/10.5281/zenodo.25785376)
[![npm version](https://img.shields.io/npm/v/alkaidmap-mcp.svg)](https://www.npmjs.com/package/alkaidmap-mcp)
[![Glama MCP Server](https://glama.ai/mcp/servers/alkaidmap/alkaidmap-mcp/badges/score.svg)](https://glama.ai/mcp/servers/alkaidmap/alkaidmap-mcp)
[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-Official%20OIDC-0F766E)](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.alkaidmap%2Falkaidmap-mcp/versions/latest)
[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/alkaidmap/alkaidmap-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

A zero-cost, privacy-first **Model Context Protocol (MCP)** server for international B2B trade operations and outbound infrastructure.

All core cleaning, classification, customs coverage checks, and WCO HS 2022 lookups execute **100% locally in-process** with zero paid API keys and zero data retention. Only `inspect_sender_dns` performs read-only public DNS-over-HTTPS (DoH) and RDAP lookups.

---

## Included Tools (5 Atomic Engines)

| Tool Name | Mode | What It Does |
|---|---|---|
| `clean_bl_consignees` | 100% Local | Cleans raw Bill of Lading (B/L) Consignee & Notify Party lists: strips **150+ global NVOCC forwarders, ocean carriers, customs brokers, and banks** (with Unicode diacritic & multilingual support), rescues real buyers from `TO ORDER` rows via Notify Party, splits `C/O` / `ATTN` / `/` noise, and clusters duplicate corporate suffixes (`LLC`, `L.L.C.`, `INC.`, `LTD.`) into deduplicated `uniqueBuyers`. |
| `inspect_sender_dns` | Live Read-Only (DoH + RDAP) | Audits outbound B2B sender domains: MX records, **true recursive SPF 10-DNS-lookup limit** counter, provider-targeted DKIM selectors, DMARC policy (with RFC 7489 organizational domain fallback for subdomains), BIMI, MTA-STS, 4 major DNSBL blacklists, domain age via RDAP, and copy-ready DNS fix snippets. |
| `clean_b2b_emails` | 100% Local | Zero-cost pre-cleaner before paying for SMTP verification (up to 5,000 rows): deduplicates, validates syntax, flags **30+ domain typos** (`gmial.com`, `hotmial.com`), blocks disposable/burner domains, separates personal webmail, and classifies role-based addresses (`procurement`, `generic_inbox`, `system_noreply`). |
| `check_customs_coverage` | 100% Local | Queries a **44-country international customs & B/L transparency matrix**, reporting consignee disclosure (`showsConsignee`), publication lag (`dataLagDays`), local tax ID field (`taxIdField`), FOB disclosure (`showsFobValue`), freight forwarder noise level (`forwarderNoiseLevel`), and free official verification portals (`freeOfficialSource`). |
| `lookup_hs2022_code` | 100% Local | Offline search over the official **WCO Harmonized System (HS 2022)** 6-digit nomenclature (~5,600 subheadings) supporting 4–6 digit prefix lookup, English/Chinese keywords, and colloquial B2B product synonyms. |

---

## Quick Start

### Requirements
- Node.js `>= 20.0.0`

### Run via `npx` (Stdio Transport)

```bash
npx -y alkaidmap-mcp
```

### Claude Desktop / Cursor / Windsurf / Cline Configuration

Add the following entry to your MCP client configuration file (e.g. `claude_desktop_config.json` or `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "alkaidmap": {
      "command": "npx",
      "args": ["-y", "alkaidmap-mcp"]
    }
  }
}
```

### Try Online on Glama

You can inspect all 5 tools, review the server's quality score, and test `alkaidmap-mcp` directly in your browser using the [MCP Inspector](https://glama.ai/mcp/inspector) on the [Alkaid-Map Glama MCP listing](https://glama.ai/mcp/servers/alkaidmap/alkaidmap-mcp) before installing locally.

### Run from Local Source

```bash
git clone https://github.com/alkaidmap/alkaidmap-mcp.git
cd alkaidmap-mcp
npm install
npm run build
npm test
node dist/index.js
```

---

## Tool Parameters Reference

### 1. `clean_bl_consignees`
- `rawText` (`string`, required): CSV, TSV, pipe-separated, or newline-separated rows (1 column `Consignee` or 2+ columns `Consignee, Notify Party`).
- `maxRows` (`integer`, optional, default `2000`, max `5000`): Maximum rows to process.
- `includeRowDetails` (`boolean`, optional, default `true`): Set `false` on large batches to return summary metrics and deduplicated `uniqueBuyers` without per-row logs.

### 2. `inspect_sender_dns`
- `domain` (`string`, required): Outbound domain (e.g. `stripe.com`, `mail.stripe.com`) or email address.

### 3. `clean_b2b_emails`
- `emails` (`string[]`, optional, max `5000`): List of email addresses.
- `rawText` (`string`, optional): Newline/comma/semicolon/whitespace-separated email text (provide `emails` or `rawText`).
- `includeRowDetails` (`boolean`, optional, default `true`): Set `false` to omit per-email records on large lists.

### 4. `check_customs_coverage`
- `query` (`string`, optional): Country name, ISO-2 code (`US`, `DE`, `MX`, `VN`), or Chinese name. Omit to return all 44 countries.
- `region` (`"North America" | "Latin America" | "Asia-Pacific" | "Europe & GDPR" | "CIS & Africa"`, optional): Filter when listing all countries.

### 5. `lookup_hs2022_code`
- `query` (`string`, required): 4–6 digit HS code prefix or English/Chinese product keyword.
- `limit` (`integer`, optional, default `15`, max `50`): Maximum number of matches returned.

---

## Privacy & Zero-Retention Architecture

- **No telemetry, no analytics, no API keys required.**
- `clean_bl_consignees`, `clean_b2b_emails`, `check_customs_coverage`, and `lookup_hs2022_code` never make network requests.
- `inspect_sender_dns` only issues read-only public DNS-over-HTTPS (Cloudflare / Google) and RDAP queries for the requested domain.

---

## Local Free MCP vs. Alkaid-Map Cloud

`alkaidmap-mcp` is an open-source, offline-first utility server for pre-cleaning and public lookups. When you need live shipment records, buyer penetration, or verified decision-maker contacts, use the full cloud platform at [alkaidmap.com](https://alkaidmap.com):

| Capability | `alkaidmap-mcp` (Local Free / MIT) | [Alkaid-Map Cloud](https://alkaidmap.com) |
|---|---|---|
| B/L Consignee & NVOCC Cleaning | 150+ public NVOCC/carrier/bank rules (offline) | Full production filter + live 44-country B/L & customs search |
| `TO ORDER` & Masked Buyer Penetration | Extracts Notify Party from your own file | Cross-references live shipment history & company registries |
| Company & Decision-Maker Enrichment | Not included (zero paid API calls) | Official domain resolution, company profile & key buyer roles |
| Email Verification | Offline syntax, typo, disposable & role classifier | Live multi-source SMTP & catch-all verification (0 cost on bounce) |
| 44-Country Customs Matrix & HS 2022 | Full offline reference lookup | Integrated with live HS-code importer discovery & Excel exports |
| Pricing & Privacy | Free forever, MIT license, 0 data leaves your machine | Pay-as-you-go credits, zero PII retention |

---

## Web Interface & Contact

Browser-based interactive versions of these utilities (no login required) and the full B2B trade intelligence workspace are hosted at [alkaidmap.com](https://alkaidmap.com).

For technical feedback, data-coverage corrections, or enterprise inquiries, contact [support@alkaidmap.com](mailto:support@alkaidmap.com).

## Citation

If you reference `alkaidmap-mcp` in technical documentation, benchmarks, or research workflows:

```bibtex
@software{alkaidmap_mcp_2026,
  author       = {AlkaidMap},
  title        = {{alkaidmap-mcp: Zero-API-Key MCP Server for International Trade Data Cleaning, Sender DNS Auditing, and HS 2022 Lookup}},
  version      = {1.0.1},
  publisher    = {Zenodo},
  doi          = {10.5281/zenodo.25785376},
  url          = {https://doi.org/10.5281/zenodo.25785376}
}
```

## License

MIT License — see [LICENSE](./LICENSE).
