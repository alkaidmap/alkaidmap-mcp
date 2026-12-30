export interface CustomsCountry {
  country: string;
  code: string;
  region: 'North America' | 'Latin America' | 'Asia-Pacific' | 'Europe & GDPR' | 'CIS & Africa';
  docType: 'Bill of Lading' | 'Customs Declaration' | 'Mirror / Statistical';
  showsConsignee: boolean;
  showsShipper: boolean;
  showsFobValue: boolean;
  showsHsCode: boolean;
  /** Typical publication lag from arrival/clearance to commercial feed availability */
  dataLagDays: string;
  /** Official importer tax/customs ID field when disclosed (e.g. RFC, CNPJ, RUC, IEC) */
  taxIdField: string | null;
  /** Typical NVOCC / forwarder noise ratio in consignee fields */
  forwarderNoiseLevel: 'High' | 'Medium' | 'Low' | 'N/A (Mirror)';
  /** Official free government / multilateral portal for independent cross-checking */
  freeOfficialSource: string;
  notes: string;
}

export const CUSTOMS_COUNTRIES: CustomsCountry[] = [
  { country: 'United States', code: 'US', region: 'North America', docType: 'Bill of Lading', showsConsignee: true, showsShipper: true, showsFobValue: false, showsHsCode: true, dataLagDays: '3–7 days', taxIdField: null, forwarderNoiseLevel: 'High', freeOfficialSource: 'USITC DataWeb / CBP AMS', notes: 'Sea manifests (AMS). High freight-forwarder & TO ORDER ratio—requires automated stripping.' },
  { country: 'Mexico', code: 'MX', region: 'North America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'RFC', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'DataMexico / SIAVI', notes: 'Full pedimento customs declarations with FOB/CIF value, tax ID (RFC) & 8-digit HS.' },
  { country: 'Canada', code: 'CA', region: 'North America', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '30–45 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'Canadian Importers Database (ISED)', notes: 'Direct Canadian B/L is restricted; buyer records reconstructed via US transshipment & mirror flows.' },
  { country: 'Brazil', code: 'BR', region: 'Latin America', docType: 'Bill of Lading', showsConsignee: true, showsShipper: true, showsFobValue: false, showsHsCode: true, dataLagDays: '10–20 days', taxIdField: 'CNPJ', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'Comex Stat (MDIC)', notes: 'Strong sea manifest coverage with CNPJ tax identifiers for importer verification.' },
  { country: 'Colombia', code: 'CO', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'NIT', forwarderNoiseLevel: 'Low', freeOfficialSource: 'DIAN / DANE Trade Portal', notes: 'Granular customs declarations including NIT tax ID, FOB value, and unit price.' },
  { country: 'Chile', code: 'CL', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–25 days', taxIdField: 'RUT', forwarderNoiseLevel: 'Low', freeOfficialSource: 'Aduanas Chile Open Data', notes: 'High transparency: buyer RUT, brand names, CIF/FOB values, and detailed SKU text.' },
  { country: 'Peru', code: 'PE', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '10–20 days', taxIdField: 'RUC', forwarderNoiseLevel: 'Low', freeOfficialSource: 'SUNAT Operatividad Aduanera', notes: 'SUNAT customs records with importer RUC, FOB value, and freight breakdown.' },
  { country: 'Argentina', code: 'AR', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'CUIT', forwarderNoiseLevel: 'Low', freeOfficialSource: 'INDEC Comex', notes: 'Detailed import declarations with CUIT, FOB/CIF pricing, and port of discharge.' },
  { country: 'Ecuador', code: 'EC', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'RUC', forwarderNoiseLevel: 'Low', freeOfficialSource: 'SENAE / BCE Trade Stats', notes: 'Complete importer RUC, HS 10-digit, and declared customs value.' },
  { country: 'Panama', code: 'PA', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–35 days', taxIdField: 'RUC', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'INEC Panama / ANA SIGA', notes: 'ANA SIGA customs declarations (DUA/DMC) covering Colon Free Zone imports & re-exports with CIF/FOB value.' },
  { country: 'Costa Rica', code: 'CR', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–35 days', taxIdField: 'Cedula Juridica', forwarderNoiseLevel: 'Low', freeOfficialSource: 'PROCOMER Trade Portal', notes: 'Includes named consignee, HS code, weight, and CIF value.' },
  { country: 'Paraguay', code: 'PY', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'RUC', forwarderNoiseLevel: 'Low', freeOfficialSource: 'DNIT / DNA Paraguay', notes: 'Full customs declaration with importer tax ID and unit pricing.' },
  { country: 'Uruguay', code: 'UY', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'RUT', forwarderNoiseLevel: 'Low', freeOfficialSource: 'Uruguay XXI Trade Data', notes: 'Named importers with FOB/CIF valuation and port records.' },
  { country: 'Bolivia', code: 'BO', region: 'Latin America', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–40 days', taxIdField: 'NIT', forwarderNoiseLevel: 'Low', freeOfficialSource: 'INE Bolivia Comex', notes: 'Customs declaration feed covering machinery, auto parts, and consumer goods.' },
  { country: 'Venezuela', code: 'VE', region: 'Latin America', docType: 'Bill of Lading', showsConsignee: true, showsShipper: true, showsFobValue: false, showsHsCode: true, dataLagDays: '20–40 days', taxIdField: 'RIF', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'UN Comtrade (Partner Mirror)', notes: 'Maritime manifest records (SIDUNEA) with consignee, RIF tax ID, and container weight (no official FOB valuation).' },
  { country: 'India', code: 'IN', region: 'Asia-Pacific', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '10–20 days', taxIdField: 'IEC', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'DGFT Tradestat / ICEGATE', notes: 'Bill of Entry data with IEC code, unit price, FOB/CIF value, and port.' },
  { country: 'Vietnam', code: 'VN', region: 'Asia-Pacific', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–25 days', taxIdField: 'Tax Code (MST)', forwarderNoiseLevel: 'Low', freeOfficialSource: 'Vietnam Customs Statistics', notes: 'Comprehensive import/export declarations with tax ID, quantity, and unit value.' },
  { country: 'Indonesia', code: 'ID', region: 'Asia-Pacific', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–35 days', taxIdField: 'NPWP / NIB', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'BPS Statistics Indonesia', notes: 'Named PT importers, 8-digit HS code, gross weight, and declared FOB.' },
  { country: 'Philippines', code: 'PH', region: 'Asia-Pacific', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'PSA OpenSTAT / BOC', notes: 'BOC E2M import entries (SAD) covering Manila, Cebu, and Subic Bay with TIN, AHTN HS code, and declared customs value.' },
  { country: 'Pakistan', code: 'PK', region: 'Asia-Pacific', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: 'NTN', forwarderNoiseLevel: 'Low', freeOfficialSource: 'PBS / WeBOC Stats', notes: 'Karachi & Port Qasim customs entries with NTN and declared value.' },
  { country: 'Bangladesh', code: 'BD', region: 'Asia-Pacific', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–35 days', taxIdField: 'BIN', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'NBR / EPB Bangladesh', notes: 'Chittagong customs declarations—strong for textiles, hardware, and machinery.' },
  { country: 'Sri Lanka', code: 'LK', region: 'Asia-Pacific', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–40 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'Sri Lanka Customs Stats', notes: 'Colombo port import records with consignee and HS details.' },
  { country: 'Turkey', code: 'TR', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '30–45 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'TurkStat / MERSIS Registry', notes: 'Direct Turkish customs restricts named importer release; buyers reconstructed via partner export declarations, transit manifests & MERSIS lookup.' },
  { country: 'United Kingdom', code: 'GB', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '30–45 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'UKTradeInfo (HMRC) + Companies House', notes: 'HMRC publishes importer lists by HS/month without shipment-level price; enriched via mirror B/L + web intelligence.' },
  { country: 'Germany', code: 'DE', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '45–60 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'Eurostat Comext / Destatis GENESIS', notes: 'EU GDPR restricts direct named customs manifests. Alkaid-Map pairs mirror origin records with domain-verified EU buyer discovery.' },
  { country: 'Netherlands', code: 'NL', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '45–60 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'Eurostat Comext / CBS StatLine', notes: 'Rotterdam gateway—covered via export-country mirror declarations + corporate registry enrichment.' },
  { country: 'France', code: 'FR', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '45–60 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'Douane.gouv.fr (Lekiosque) / Eurostat', notes: 'EU GDPR boundary applies; use mirror trade flows + Alkaid-Map buyer enrichment.' },
  { country: 'Spain', code: 'ES', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '45–60 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'DataComex (ICEX) / Eurostat', notes: 'EU GDPR boundary applies; Valencia/Barcelona buyers surfaced via origin customs & waterfall search.' },
  { country: 'Italy', code: 'IT', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '45–60 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'Coeweb (ISTAT) / Eurostat', notes: 'EU GDPR boundary applies; strong mirror coverage from India, Vietnam, and LATAM exports.' },
  { country: 'Poland', code: 'PL', region: 'Europe & GDPR', docType: 'Mirror / Statistical', showsConsignee: false, showsShipper: false, showsFobValue: true, showsHsCode: true, dataLagDays: '45–60 days', taxIdField: null, forwarderNoiseLevel: 'N/A (Mirror)', freeOfficialSource: 'GUS SWAiD / Eurostat Comext', notes: 'EU GDPR boundary applies; covered via mirror records and domain buyer discovery.' },
  { country: 'Ukraine', code: 'UA', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–35 days', taxIdField: 'EDRPOU', forwarderNoiseLevel: 'Low', freeOfficialSource: 'State Customs Service of Ukraine', notes: 'Full customs declaration with company name, HS code, and value.' },
  { country: 'Kazakhstan', code: 'KZ', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–35 days', taxIdField: 'BIN', forwarderNoiseLevel: 'Low', freeOfficialSource: 'Bureau of National Statistics KZ', notes: 'Central Asia transit & import declarations with FOB valuation.' },
  { country: 'Uzbekistan', code: 'UZ', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–40 days', taxIdField: 'INN', forwarderNoiseLevel: 'Low', freeOfficialSource: 'State Customs Committee UZ', notes: 'Named consignees, HS codes, and unit value.' },
  { country: 'Russia', code: 'RU', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '30–60 days', taxIdField: 'INN', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'UN Comtrade (Partner Mirror)', notes: 'Historical and partner-reported customs declarations.' },
  { country: 'Kenya', code: 'KE', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–40 days', taxIdField: 'KRA PIN', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'KNBS / UN Comtrade', notes: 'Mombasa port import declarations with consignee and CIF value.' },
  { country: 'Uganda', code: 'UG', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–45 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Low', freeOfficialSource: 'UBOS / UN Comtrade', notes: 'East Africa inland import declarations with buyer name & HS.' },
  { country: 'Nigeria', code: 'NG', region: 'CIS & Africa', docType: 'Bill of Lading', showsConsignee: true, showsShipper: true, showsFobValue: false, showsHsCode: true, dataLagDays: '15–30 days', taxIdField: null, forwarderNoiseLevel: 'High', freeOfficialSource: 'NBS Nigeria / UN Comtrade', notes: 'Lagos / Tin Can Island sea manifests with importer names.' },
  { country: 'Ghana', code: 'GH', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '20–40 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'GSS / UN Comtrade', notes: 'Tema port customs records with buyer name and value.' },
  { country: 'Ethiopia', code: 'ET', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–45 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Low', freeOfficialSource: 'ECC / UN Comtrade', notes: 'Import declarations via Djibouti corridor with buyer name & HS.' },
  { country: 'Tanzania', code: 'TZ', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–45 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'TRA / UN Comtrade', notes: 'Dar es Salaam port customs entries with consignee and value.' },
  { country: 'Ivory Coast', code: 'CI', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–45 days', taxIdField: 'CC', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'INS Cote d\'Ivoire / UN Comtrade', notes: 'Abidjan customs declarations for West Africa distributors.' },
  { country: 'Cameroon', code: 'CM', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–45 days', taxIdField: 'NIU', forwarderNoiseLevel: 'Medium', freeOfficialSource: 'INS Cameroon / UN Comtrade', notes: 'Douala port import records with consignee and HS.' },
  { country: 'Namibia', code: 'NA', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–45 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Low', freeOfficialSource: 'NSA Namibia / UN Comtrade', notes: 'Walvis Bay customs entries for Southern Africa.' },
  { country: 'Botswana', code: 'BW', region: 'CIS & Africa', docType: 'Customs Declaration', showsConsignee: true, showsShipper: true, showsFobValue: true, showsHsCode: true, dataLagDays: '25–45 days', taxIdField: 'TIN', forwarderNoiseLevel: 'Low', freeOfficialSource: 'Statistics Botswana / UN Comtrade', notes: 'Named importer declarations with HS code and value.' },
];

/**
 * MCP-ready helper: look up coverage & anti-scam boundary by country name, ISO-2 code, or region.
 */
export function checkCustomsCountryCoverage(query: string): {
  matched: CustomsCountry[];
  summary: {
    totalSupported: number;
    directNamedBuyersCount: number;
    fobDisclosedCount: number;
    mirrorOnlyCount: number;
  };
} {
  const q = String(query || '').trim().toLowerCase();
  let matched: CustomsCountry[];
  if (!q) {
    matched = CUSTOMS_COUNTRIES;
  } else {
    const exactCode = CUSTOMS_COUNTRIES.filter((c) => c.code.toLowerCase() === q);
    matched =
      exactCode.length > 0
        ? exactCode
        : CUSTOMS_COUNTRIES.filter(
            (c) =>
              c.country.toLowerCase().includes(q) ||
              c.region.toLowerCase().includes(q) ||
              c.docType.toLowerCase().includes(q),
          );
  }

  return {
    matched,
    summary: {
      totalSupported: CUSTOMS_COUNTRIES.length,
      directNamedBuyersCount: CUSTOMS_COUNTRIES.filter((c) => c.showsConsignee).length,
      fobDisclosedCount: CUSTOMS_COUNTRIES.filter((c) => c.showsFobValue).length,
      mirrorOnlyCount: CUSTOMS_COUNTRIES.filter((c) => c.docType === 'Mirror / Statistical').length,
    },
  };
}

export interface HsCodeEntry {
  hs: string;
  industry: string;
  description: string;
  typicalBuyers: string;
}

export const HS_QUICK_DIRECTORY: HsCodeEntry[] = [
  { hs: '9405.42', industry: 'LED & Energy Storage', description: 'Commercial LED luminaires & high-bay fixtures', typicalBuyers: 'Electrical wholesalers, lighting project distributors' },
  { hs: '8507.60', industry: 'LED & Energy Storage', description: 'Lithium-ion / LiFePO4 battery packs & solar storage', typicalBuyers: 'Solar EPCs, energy storage integrators' },
  { hs: '9503.00', industry: 'Toys & Homeware', description: 'STEM educational toys, puzzles & plastic playsets', typicalBuyers: 'Regional toy chains, discount wholesale importers' },
  { hs: '3924.10', industry: 'Toys & Homeware', description: 'Plastic tableware, kitchen organizers & storage bins', typicalBuyers: 'Homeware retailers, dollar-store importers' },
  { hs: '6104.63', industry: 'Apparel & Footwear', description: 'Knitted synthetic activewear, leggings & trousers', typicalBuyers: 'DTC athleisure brands, sportswear distributors' },
  { hs: '6404.11', industry: 'Apparel & Footwear', description: 'Athletic & running footwear with rubber/EVA outer soles', typicalBuyers: 'Footwear wholesalers, regional sport chains' },
  { hs: '8708.30', industry: 'Auto & Moto Parts', description: 'Mounted brake linings, ceramic pads & disc rotors', typicalBuyers: 'Aftermarket auto parts chains, regional jobbers' },
  { hs: '8714.10', industry: 'Auto & Moto Parts', description: 'Motorcycle spare parts, sprockets, levers & accessories', typicalBuyers: 'Moto distributors across LATAM & Southeast Asia' },
  { hs: '9401.31', industry: 'Furniture & Building', description: 'Ergonomic swivel office chairs & commercial seating', typicalBuyers: 'Office furniture dealers, workspace contractors' },
  { hs: '9403.60', industry: 'Furniture & Building', description: 'Wooden & outdoor hospitality furniture sets', typicalBuyers: 'Resort procurement firms, furniture importers' },
  { hs: '8481.80', industry: 'Industrial Hardware', description: 'Industrial ball valves, gate valves & flow controls', typicalBuyers: 'MRO suppliers, industrial piping distributors' },
  { hs: '8205.59', industry: 'Industrial Hardware', description: 'Hand tools, mechanics wrench sets & workshop kits', typicalBuyers: 'Hardware chains, industrial tool importers' },
  { hs: '8509.80', industry: 'Pet Tech & Medical', description: 'Smart automatic pet feeders, fountains & grooming devices', typicalBuyers: 'Pet specialty chains, Amazon/Shopify DTC brands' },
  { hs: '3005.90', industry: 'Pet Tech & Medical', description: 'Sterile adhesive dressings, gauze & medical consumables', typicalBuyers: 'Hospital supply distributors, pharmacy importers' },
];
