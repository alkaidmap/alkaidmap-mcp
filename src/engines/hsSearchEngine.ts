/**
 * Pure TypeScript WCO HS 2022 Semantic Synonym & Word-Boundary Search Engine (v2.1)
 * ---------------------------------------------------------------------------------
 * Zero React dependency, zero paid API cost — shared by Web UI (EN + CN) & MCP Server.
 * Fixes in v2.1:
 * - Removed reverse substring trigger hijacking ("water" no longer hijacked by "water bottle",
 *   "汽车" no longer hijacked by "汽车配件", "不锈钢" no longer hijacked by "不锈钢杯").
 * - Split mixed heading rules cleanly (speaker vs headphones, t-shirt vs hoodie).
 * - Added 120+ high-frequency EN/ZH export product mappings (ceramic mug, data cable, water pump,
 *   down jacket, mattress, passenger car, stainless steel, etc.).
 * - Added partial-hit fallback (downweighted) for multi-word English queries (>=2 terms).
 */

export interface HsDataset {
  version: string;
  chapters: Record<string, string>;
  /** [code, description, digitLength] */
  items: [string, string, number][];
}

export interface HsSearchResult {
  code: string;
  formattedCode: string;
  desc: string;
  len: number;
  chapter: string;
  chapterTitle: string;
  score: number;
  matchedBy?: 'code' | 'synonym' | 'exact_term' | 'chapter';
}

export interface HsSearchOptions {
  levelFilter?: 'all' | '6' | '4' | '2';
  chapterFilter?: string;
  limit?: number;
}

interface SynonymRule {
  triggers: string[];
  wcoTerms: string[];
  boostCodes: string[];
}

/**
 * 覆盖中国海关 7 大主力出口行业 + 120+ 高频中英文外贸口语 → WCO HS 2022 映射表
 * 每条规则严格对应单一税目族，避免同组异品分数倒挂。
 */
const TRADE_SYNONYM_RULES: SynonymRule[] = [
  // ==================== 1. 电气新能源、家电与 3C ====================
  {
    triggers: ['solar panel', 'solar module', 'pv panel', 'pv module', 'solar cell', '光伏板', '太阳能板', '光伏组件', '光伏'],
    wcoTerms: ['photovoltaic', 'solar'],
    boostCodes: ['854143', '854142', '854140', '8541'],
  },
  {
    triggers: ['lithium battery', 'lithium ion', 'lifepo4', 'lfp battery', 'battery pack', 'energy storage', 'ev battery', '锂电池', '储能电池', '锂电芯', '户外电源'],
    wcoTerms: ['lithium-ion', 'accumulators', 'electric accumulators'],
    boostCodes: ['850760', '850780', '8507'],
  },
  {
    triggers: ['power bank', 'powerbank', 'portable charger', '充电宝', '移动电源'],
    wcoTerms: ['lithium-ion', 'accumulators', 'static converters'],
    boostCodes: ['850760', '850440'],
  },
  {
    triggers: ['led', 'led light', 'led lamp', 'led luminaire', 'led bulb', 'led strip', 'high bay', 'street light', 'led灯', '照明灯', '灯具', '路灯', '工矿灯', '台灯'],
    wcoTerms: ['light-emitting diode', 'luminaires', 'lamps'],
    boostCodes: ['940542', '940541', '853952', '853951', '854141'],
  },
  {
    triggers: ['inverter', 'solar inverter', 'ev charger', 'charger', 'power adapter', '逆变器', '充电桩', '充电器', '电源适配器'],
    wcoTerms: ['static converters', 'rectifiers'],
    boostCodes: ['850440', '8504'],
  },
  {
    triggers: ['transformer', 'power transformer', '变压器'],
    wcoTerms: ['electrical transformers'],
    boostCodes: ['850421', '850431', '850432', '8504'],
  },
  {
    triggers: ['usb cable', 'data cable', 'charging cable', 'hdmi cable', 'power cord', 'wire harness', '数据线', '充电线', '电线电缆', '电缆', '线束'],
    wcoTerms: ['electric conductors', 'fitted with connectors', 'co-axial cable'],
    boostCodes: ['854442', '854449', '854420', '8544'],
  },
  {
    triggers: ['phone case', 'iphone case', 'mobile case', 'smartphone cover', '手机壳', '手机保护套'],
    wcoTerms: ['plastics', 'cases', 'articles of plastics'],
    boostCodes: ['392690', '420232', '420231', '420292'],
  },
  {
    triggers: ['earbuds', 'headphones', 'earphones', 'tws', 'headset', '蓝牙耳机', '耳机', '头戴式耳机'],
    wcoTerms: ['headphones', 'earphones'],
    boostCodes: ['851830'],
  },
  {
    triggers: ['bluetooth speaker', 'speaker', 'speakers', 'loudspeaker', 'soundbar', 'portable speaker', '音箱', '蓝牙音箱', '音响', '扬声器'],
    wcoTerms: ['loudspeakers'],
    boostCodes: ['851821', '851822', '851829', '8518'],
  },
  {
    triggers: ['microphone', 'mic', '麦克风', '话筒'],
    wcoTerms: ['microphones'],
    boostCodes: ['851810'],
  },
  {
    triggers: ['smartwatch', 'smart watch', 'fitness tracker', '智能手表', '智能手环', '手环'],
    wcoTerms: ['wrist-watches', 'transmission', 'reception'],
    boostCodes: ['851762', '910212', '910219'],
  },
  {
    triggers: ['drone', 'uav', 'quadcopter', '无人机'],
    wcoTerms: ['unmanned aircraft'],
    boostCodes: ['880622', '880623', '880624', '8806'],
  },
  {
    triggers: ['cctv', 'security camera', 'ip camera', 'webcam', 'dashcam', '监控摄像头', '摄像头', '行车记录仪'],
    wcoTerms: ['television cameras', 'digital cameras', 'video camera'],
    boostCodes: ['852589', '852581', '852583', '8525'],
  },
  {
    triggers: ['router', 'wifi router', 'network switch', '路由器', '交换机'],
    wcoTerms: ['reception', 'conversion', 'transmission', 'voice, images'],
    boostCodes: ['851762', '851769'],
  },
  {
    triggers: ['laptop', 'notebook computer', 'tablet', 'ipad', '笔记本电脑', '平板电脑'],
    wcoTerms: ['portable automatic data processing', 'automatic data processing'],
    boostCodes: ['847130', '8471'],
  },
  {
    triggers: ['keyboard', 'mouse', 'computer mouse', '键盘', '鼠标'],
    wcoTerms: ['input or output units'],
    boostCodes: ['847160'],
  },
  {
    triggers: ['monitor', 'lcd monitor', 'display screen', '显示器', '液晶显示器'],
    wcoTerms: ['monitors'],
    boostCodes: ['852852', '852859', '8528'],
  },
  {
    triggers: ['projector', '投影仪', '投影机'],
    wcoTerms: ['projectors'],
    boostCodes: ['852862', '852869'],
  },
  {
    triggers: ['pcb', 'printed circuit', 'circuit board', '电路板', '线路板'],
    wcoTerms: ['printed circuits'],
    boostCodes: ['853400', '8534'],
  },
  {
    triggers: ['ic', 'microchip', 'semiconductor', 'integrated circuit', '芯片', '集成电路'],
    wcoTerms: ['electronic integrated circuits'],
    boostCodes: ['854231', '854232', '854239', '8542'],
  },
  {
    triggers: ['connector', 'terminal block', 'plug', 'socket', '连接器', '接插件', '插座', '插头'],
    wcoTerms: ['plugs and sockets', 'electrical apparatus for switching'],
    boostCodes: ['853669', '853690', '8536'],
  },
  {
    triggers: ['air conditioner', 'ac unit', 'heat pump', '空调', '热泵'],
    wcoTerms: ['air conditioning machines'],
    boostCodes: ['841510', '841581', '841582', '8415'],
  },
  {
    triggers: ['refrigerator', 'fridge', 'freezer', '冰箱', '冰柜', '冷柜'],
    wcoTerms: ['refrigerators', 'freezers'],
    boostCodes: ['841810', '841821', '841840', '8418'],
  },
  {
    triggers: ['washing machine', 'washer', '洗衣机'],
    wcoTerms: ['washing machines'],
    boostCodes: ['845011', '845020', '8450'],
  },
  {
    triggers: ['vacuum cleaner', 'robot vacuum', '吸尘器', '扫地机器人'],
    wcoTerms: ['vacuum cleaners'],
    boostCodes: ['850811', '850819', '8508'],
  },
  {
    triggers: ['air fryer', 'coffee maker', 'coffee machine', 'electric kettle', 'toaster', 'microwave', '空气炸锅', '咖啡机', '电水壶', '微波炉', '电饭煲', '小家电'],
    wcoTerms: ['electro-thermic', 'coffee or tea makers', 'microwave ovens', 'ovens'],
    boostCodes: ['851671', '851660', '851650', '851679', '8516'],
  },
  {
    triggers: ['hair dryer', 'hair straightener', 'curling iron', '吹风机', '电吹风', '卷发棒'],
    wcoTerms: ['hair dryers', 'hair-dressing'],
    boostCodes: ['851631', '851632'],
  },
  {
    triggers: ['electric fan', 'ceiling fan', 'standing fan', '电风扇', '风扇', '吊扇'],
    wcoTerms: ['fans'],
    boostCodes: ['841451', '841459'],
  },
  {
    triggers: ['electric motor', 'servo motor', 'stepper motor', 'dc motor', '电机', '马达', '伺服电机'],
    wcoTerms: ['electric motors'],
    boostCodes: ['850110', '850131', '850152', '8501'],
  },
  {
    triggers: ['generator', 'diesel generator', '发电机', '发电机组'],
    wcoTerms: ['generating sets', 'generators'],
    boostCodes: ['850211', '850212', '850220', '8502'],
  },

  // ==================== 2. 义乌小商品、日用家居与玩具 ====================
  {
    triggers: ['ceramic mug', 'coffee mug', 'mug', 'mugs', 'ceramic cup', 'porcelain cup', 'porcelain mug', '陶瓷杯', '马克杯', '瓷杯', '咖啡杯'],
    wcoTerms: ['tableware', 'porcelain', 'china', 'ceramic'],
    boostCodes: ['691110', '691200', '6911', '6912'],
  },
  {
    triggers: ['stainless steel tumbler', 'tumbler', 'insulated mug', 'thermos', 'vacuum flask', 'water bottle', '保温杯', '保温壶', '不锈钢杯', '水杯'],
    wcoTerms: ['vacuum flasks', 'stainless steel', 'table, kitchen'],
    boostCodes: ['961700', '732393', '392410'],
  },
  {
    triggers: ['glass cup', 'glassware', 'wine glass', 'glass bottle', '玻璃杯', '玻璃瓶', '玻璃器皿'],
    wcoTerms: ['glassware', 'drinking glasses', 'carboys, bottles'],
    boostCodes: ['701328', '701337', '701090', '7013'],
  },
  {
    triggers: ['plastic container', 'storage bin', 'storage box', 'lunch box', 'kitchenware', 'tableware', '收纳盒', '保鲜盒', '塑料餐具', '塑料制品', '日用品'],
    wcoTerms: ['tableware', 'kitchenware', 'plastics'],
    boostCodes: ['392410', '392490', '392310', '392690'],
  },
  {
    triggers: ['silicone mold', 'silicone mould', 'silicone kitchenware', '硅胶模具', '硅胶制品'],
    wcoTerms: ['articles of plastics', 'tableware and kitchenware'],
    boostCodes: ['392410', '392690', '848079'],
  },
  {
    triggers: ['cookware', 'frying pan', 'pot', 'kitchen knife', 'cutlery', '厨具', '不粘锅', '炒锅', '刀具', '餐具'],
    wcoTerms: ['table, kitchen or other household articles', 'knives', 'spoons, forks'],
    boostCodes: ['732393', '761510', '821192', '821599'],
  },
  {
    triggers: ['toy', 'toys', 'stem toy', 'plush toy', 'building blocks', 'puzzle', 'action figure', '玩具', '积木', '毛绒玩具', '益智玩具'],
    wcoTerms: ['toys', 'puzzles', 'dolls', 'tricycles'],
    boostCodes: ['950300', '9503', '950490'],
  },
  {
    triggers: ['sunglasses', 'eyewear', 'reading glasses', '太阳镜', '墨镜', '眼镜'],
    wcoTerms: ['sunglasses', 'spectacles'],
    boostCodes: ['900410', '900490', '9004'],
  },
  {
    triggers: ['umbrella', 'parasol', '雨伞', '遮阳伞'],
    wcoTerms: ['umbrellas'],
    boostCodes: ['660191', '660199', '6601'],
  },
  {
    triggers: ['camping tent', 'tent', 'sleeping bag', '露营帐篷', '帐篷', '睡袋'],
    wcoTerms: ['tents', 'sleeping bags'],
    boostCodes: ['630622', '630629', '940430', '6306'],
  },
  {
    triggers: ['yoga mat', 'fitness mat', 'dumbbell', 'resistance band', '瑜伽垫', '健身器材', '哑铃'],
    wcoTerms: ['gymnastics', 'athletics', 'cellular rubber'],
    boostCodes: ['950691', '401691', '391890'],
  },
  {
    triggers: ['packaging box', 'carton', 'corrugated box', 'paper bag', 'gift box', '包装盒', '纸箱', '纸袋', '礼盒'],
    wcoTerms: ['cartons', 'boxes', 'paperboard', 'sacks and bags'],
    boostCodes: ['481910', '481920', '481940', '4819'],
  },
  {
    triggers: ['stationery', 'notebook', 'ballpoint pen', 'marker', '文具', '笔记本', '圆珠笔', '马克笔'],
    wcoTerms: ['ball point pens', 'felt tipped', 'notebooks', 'registers'],
    boostCodes: ['960810', '960820', '482010', '482020'],
  },
  {
    triggers: ['christmas decoration', 'festive decoration', 'party supplies', '圣诞装饰', '节日装饰', '派对用品'],
    wcoTerms: ['festive', 'christmas', 'carnival'],
    boostCodes: ['950510', '950590', '9505'],
  },
  {
    triggers: ['jewelry', 'imitation jewelry', 'necklace', 'earrings', 'bracelet', '饰品', '首饰', '项链', '耳环', '手链'],
    wcoTerms: ['imitation jewellery', 'jewellery'],
    boostCodes: ['711719', '711790', '711311'],
  },
  {
    triggers: ['towel', 'bath towel', 'bedding', 'bed sheet', 'duvet cover', 'curtain', 'carpet', 'rug', '毛巾', '浴巾', '床上用品', '床单', '四件套', '窗帘', '地毯'],
    wcoTerms: ['bed linen', 'toilet linen', 'curtains', 'carpets'],
    boostCodes: ['630260', '630221', '630231', '630392', '570339'],
  },

  // ==================== 3. 服装鞋帽与箱包 ====================
  {
    triggers: ['sneakers', 'running shoes', 'athletic shoes', 'sports shoes', 'trainers', '运动鞋', '跑鞋', '球鞋'],
    wcoTerms: ['sports footwear', 'footwear', 'outer soles of rubber'],
    boostCodes: ['640411', '640219', '640299', '640319'],
  },
  {
    triggers: ['leather shoes', 'boots', 'sandals', 'slippers', 'footwear', '皮鞋', '靴子', '凉鞋', '拖鞋', '鞋子'],
    wcoTerms: ['footwear', 'outer soles'],
    boostCodes: ['640399', '640299', '640419', '640220'],
  },
  {
    triggers: ['leggings', 'activewear', 'yoga pants', 'sportswear', '瑜伽裤', '运动服', '健身服'],
    wcoTerms: ['trousers', 'knitted', 'synthetic fibres'],
    boostCodes: ['610463', '610343', '611212', '610990'],
  },
  {
    triggers: ['t-shirt', 'tshirt', 'tee', 'polo shirt', 't恤', '文化衫', 'polo衫'],
    wcoTerms: ['t-shirts', 'singlets'],
    boostCodes: ['610910', '610990', '610510'],
  },
  {
    triggers: ['hoodie', 'sweatshirt', 'pullover', 'sweater', 'cardigan', '卫衣', '连帽衫', '毛衣', '针织衫'],
    wcoTerms: ['jerseys', 'pullovers', 'cardigans'],
    boostCodes: ['611020', '611030', '611011', '6110'],
  },
  {
    triggers: ['down jacket', 'puffer jacket', 'winter jacket', 'coat', 'overcoat', '羽绒服', '棉服', '外套', '冲锋衣', '夹克'],
    wcoTerms: ['anoraks', 'wind-cheaters', 'overcoats', 'jackets'],
    boostCodes: ['620140', '620240', '620190', '620290', '6201', '6202'],
  },
  {
    triggers: ['jeans', 'denim', 'trousers', 'pants', '牛仔裤', '长裤', '裤子'],
    wcoTerms: ['trousers', 'breeches', 'denim'],
    boostCodes: ['620342', '620462', '620343', '620463'],
  },
  {
    triggers: ['dress', 'skirt', 'blouse', 'shirt', '连衣裙', '半身裙', '衬衫', '衬衣', '女装'],
    wcoTerms: ['dresses', 'skirts', 'blouses', 'shirts'],
    boostCodes: ['620443', '620442', '620520', '620640'],
  },
  {
    triggers: ['socks', 'hosiery', 'underwear', 'lingerie', 'bra', 'swimwear', 'bikini', '袜子', '内衣', '文胸', '泳衣'],
    wcoTerms: ['hosiery', 'socks', 'underpants', 'brassieres', 'swimwear'],
    boostCodes: ['611595', '611596', '610711', '610821', '621210', '611241'],
  },
  {
    triggers: ['cap', 'baseball cap', 'hat', 'beanie', 'scarf', '帽子', '棒球帽', '围巾'],
    wcoTerms: ['hats', 'headgear', 'scarves'],
    boostCodes: ['650500', '650699', '621430'],
  },
  {
    triggers: ['backpack', 'handbag', 'luggage', 'suitcase', 'tote bag', 'wallet', '双肩包', '背包', '手提包', '行李箱', '拉杆箱', '帆布包', '钱包', '箱包'],
    wcoTerms: ['trunks', 'suit-cases', 'handbags', 'containers'],
    boostCodes: ['420212', '420222', '420292', '420232'],
  },

  // ==================== 4. 汽配摩配与整车出行 ====================
  {
    triggers: ['passenger car', 'automobile', 'motor car', 'sedan', 'suv', 'ev car', 'electric car', '汽车', '整车', '乘用车', '轿车', '新能源汽车'],
    wcoTerms: ['motor cars', 'principally designed for the transport of persons'],
    boostCodes: ['870380', '870323', '870340', '870322', '8703'],
  },
  {
    triggers: ['brake pad', 'brake pads', 'brake disc', 'brake rotor', 'brake lining', '刹车片', '刹车盘', '制动器'],
    wcoTerms: ['brakes', 'servo-brakes', 'brake linings'],
    boostCodes: ['870830', '681381', '8708'],
  },
  {
    triggers: ['auto parts', 'car parts', 'bumper', 'shock absorber', 'headlight', 'wheel hub', 'oil filter', 'spark plug', 'wiper blade', '汽配', '汽车配件', '保险杠', '减震器', '车灯', '轮毂', '滤清器', '火花塞', '雨刮器'],
    wcoTerms: ['motor vehicles', 'parts and accessories'],
    boostCodes: ['870829', '870880', '870870', '870899', '851220', '842123'],
  },
  {
    triggers: ['motorcycle parts', 'moto parts', 'scooter parts', 'motorcycle', '摩配', '摩托车配件', '摩托车'],
    wcoTerms: ['motorcycles', 'parts and accessories'],
    boostCodes: ['871410', '871120', '871160'],
  },
  {
    triggers: ['e-bike', 'ebike', 'electric bike', 'electric bicycle', 'electric scooter', '电动自行车', '电动滑板车', '电动车', '平衡车'],
    wcoTerms: ['cycles', 'electric motor', 'bicycles'],
    boostCodes: ['871160', '871200'],
  },
  {
    triggers: ['bicycle', 'bike', 'mountain bike', 'road bike', '自行车', '山地车', '童车'],
    wcoTerms: ['bicycles'],
    boostCodes: ['871200'],
  },
  {
    triggers: ['tire', 'tyre', 'car tire', 'truck tire', '轮胎', '汽车轮胎'],
    wcoTerms: ['pneumatic tyres', 'rubber'],
    boostCodes: ['401110', '401120', '401140', '4011'],
  },

  // ==================== 5. 家具家居、卫浴与建材 ====================
  {
    triggers: ['office chair', 'gaming chair', 'ergonomic chair', 'swivel chair', '办公椅', '电竞椅', '人体工学椅', '转椅'],
    wcoTerms: ['swivel seats', 'seats', 'height adjustment'],
    boostCodes: ['940131', '940139', '940171', '9401'],
  },
  {
    triggers: ['sofa', 'couch', 'armchair', 'recliner', '沙发', '躺椅'],
    wcoTerms: ['seats', 'upholstered', 'wooden frames'],
    boostCodes: ['940161', '940171', '940141'],
  },
  {
    triggers: ['mattress', 'foam mattress', 'spring mattress', 'pillow', 'quilt', '床垫', '乳胶床垫', '弹簧床垫', '枕头', '羽绒被', '被子'],
    wcoTerms: ['mattresses', 'mattress supports', 'articles of bedding'],
    boostCodes: ['940421', '940429', '940490', '9404'],
  },
  {
    triggers: ['dining table', 'wooden furniture', 'outdoor furniture', 'standing desk', 'wardrobe', 'cabinet', 'bed frame', '家具', '餐桌', '升降桌', '办公桌', '户外家具', '衣柜', '橱柜', '床架'],
    wcoTerms: ['furniture', 'wooden', 'metal', 'office'],
    boostCodes: ['940360', '940330', '940320', '940350', '9403'],
  },
  {
    triggers: ['ceramic tile', 'porcelain tile', 'flooring', 'spc flooring', 'vinyl flooring', '瓷砖', '地板', '木地板', '石塑地板'],
    wcoTerms: ['ceramic flags', 'paving', 'tiles', 'floor coverings'],
    boostCodes: ['690721', '690722', '391810', '441875'],
  },
  {
    triggers: ['faucet', 'tap', 'shower head', 'sanitary ware', 'toilet', 'washbasin', '水龙头', '花洒', '卫浴', '马桶', '洗手盆', '洁具'],
    wcoTerms: ['ceramic sinks', 'wash basins', 'taps, cocks, valves'],
    boostCodes: ['848180', '691010', '691090'],
  },
  {
    triggers: ['aluminum profile', 'aluminium profile', 'aluminum door', 'window frame', '铝型材', '铝合金门窗', '门窗'],
    wcoTerms: ['aluminium', 'doors, windows', 'bars, rods and profiles'],
    boostCodes: ['760421', '760429', '761010', '7610'],
  },
  {
    triggers: ['stainless steel', 'stainless steel sheet', 'stainless steel coil', 'stainless steel pipe', '不锈钢', '不锈钢板', '不锈钢管', '钢材'],
    wcoTerms: ['stainless steel', 'flat-rolled products', 'tubes, pipes'],
    boostCodes: ['721932', '721933', '722020', '730640', '7219'],
  },

  // ==================== 6. 工业机械、泵阀与五金工具 ====================
  {
    triggers: ['water pump', 'centrifugal pump', 'submersible pump', 'hydraulic pump', 'pump', '水泵', '离心泵', '潜水泵', '液压泵', '泵'],
    wcoTerms: ['pumps for liquids', 'centrifugal pumps'],
    boostCodes: ['841370', '841381', '841360', '841350', '8413'],
  },
  {
    triggers: ['air compressor', 'compressor', '空压机', '压缩机'],
    wcoTerms: ['air or vacuum pumps', 'compressors'],
    boostCodes: ['841480', '841440', '841430', '8414'],
  },
  {
    triggers: ['ball valve', 'gate valve', 'check valve', 'solenoid valve', 'industrial valve', 'valve', '阀门', '球阀', '闸阀', '电磁阀'],
    wcoTerms: ['taps', 'cocks', 'valves'],
    boostCodes: ['848180', '848120', '848130', '848140', '8481'],
  },
  {
    triggers: ['hand tools', 'wrench', 'spanner', 'screwdriver', 'socket set', 'pliers', 'hammer', '五金工具', '手动工具', '扳手', '螺丝刀', '钳子', '套筒'],
    wcoTerms: ['spanners', 'wrenches', 'screwdrivers', 'hand tools'],
    boostCodes: ['820411', '820412', '820420', '820540', '820320', '820559'],
  },
  {
    triggers: ['power drill', 'cordless drill', 'angle grinder', 'power tool', 'chainsaw', '电动工具', '电钻', '角磨机', '电锯'],
    wcoTerms: ['tools for working in the hand', 'electric motor', 'drills'],
    boostCodes: ['846721', '846722', '846729'],
  },
  {
    triggers: ['screw', 'bolt', 'nut', 'washer', 'fastener', 'anchor bolt', '螺丝', '螺栓', '螺母', '垫片', '紧固件'],
    wcoTerms: ['screws', 'bolts', 'nuts', 'iron or steel'],
    boostCodes: ['731815', '731816', '731814', '731822', '7318'],
  },
  {
    triggers: ['bearing', 'ball bearing', 'roller bearing', '轴承', '滚珠轴承'],
    wcoTerms: ['ball bearings', 'roller bearings'],
    boostCodes: ['848210', '848220', '8482'],
  },
  {
    triggers: ['gear', 'gearbox', 'speed reducer', 'spring', 'oil seal', 'o-ring', '齿轮', '减速机', '弹簧', '密封圈'],
    wcoTerms: ['gears and gearing', 'springs', 'gaskets', 'seals'],
    boostCodes: ['848340', '732020', '401693'],
  },
  {
    triggers: ['cnc machine', 'lathe', 'milling machine', 'laser cutter', 'laser cutting machine', '数控机床', '机床', '激光切割机'],
    wcoTerms: ['machining centres', 'lathes', 'machine-tools', 'laser'],
    boostCodes: ['845710', '845811', '845611', '8459'],
  },
  {
    triggers: ['injection molding machine', 'packaging machine', 'filling machine', '注塑机', '包装机', '灌装机'],
    wcoTerms: ['injection-moulding', 'packing or wrapping machinery', 'machinery for filling'],
    boostCodes: ['847710', '842240', '842230'],
  },
  {
    triggers: ['forklift', 'excavator', 'loader', 'crane', '叉车', '挖掘机', '装载机', '起重机'],
    wcoTerms: ['fork-lift', 'excavators', 'shovels', 'cranes'],
    boostCodes: ['842710', '842720', '842952', '842951', '8426'],
  },
  {
    triggers: ['welding machine', 'welder', '焊机', '电焊机', '激光焊机'],
    wcoTerms: ['welding', 'brazing or soldering'],
    boostCodes: ['851531', '851521', '851580', '8515'],
  },
  {
    triggers: ['lawn mower', 'chainsaw', 'garden tools', '割草机', '园林工具'],
    wcoTerms: ['mowers for lawns', 'garden'],
    boostCodes: ['843311', '843319', '8201'],
  },
  {
    triggers: ['drill bit', 'saw blade', 'grinding wheel', 'abrasive', '钻头', '锯片', '砂轮', '磨料'],
    wcoTerms: ['interchangeable tools', 'saw blades', 'millstones', 'grindstones'],
    boostCodes: ['820750', '820231', '680422'],
  },

  // ==================== 7. 宠物智能、医疗耗材与美妆个护 ====================
  {
    triggers: ['dog toy', 'cat toy', 'pet toy', 'chew toy', '宠物玩具', '狗玩具', '猫玩具'],
    wcoTerms: ['toys', 'articles of plastics', 'vulcanised rubber'],
    boostCodes: ['950300', '392690', '401699'],
  },
  {
    triggers: ['pet feeder', 'cat litter box', 'pet fountain', 'pet tech', 'pet supplies', '智能喂食器', '猫砂盆', '宠物饮水机', '宠物用品', '猫爬架', '宠物窝'],
    wcoTerms: ['electro-mechanical domestic appliances', 'plastics', 'any animal'],
    boostCodes: ['850980', '392490', '842121', '420100'],
  },
  {
    triggers: ['pet food', 'dog food', 'cat food', 'pet treats', '宠物食品', '狗粮', '猫粮', '宠物零食'],
    wcoTerms: ['dog or cat food'],
    boostCodes: ['230910', '230990'],
  },
  {
    triggers: ['dog leash', 'pet collar', 'pet harness', '牵引绳', '宠物项圈', '胸背带'],
    wcoTerms: ['saddlery', 'harness', 'any animal'],
    boostCodes: ['420100'],
  },
  {
    triggers: ['medical gauze', 'bandage', 'adhesive dressing', 'wound dressing', '医用纱布', '创可贴', '敷料', '绷带'],
    wcoTerms: ['wadding', 'gauze', 'bandages', 'adhesive dressings'],
    boostCodes: ['300510', '300590', '3005'],
  },
  {
    triggers: ['syringe', 'needle', 'catheter', 'medical consumables', 'medical device', '注射器', '输液器', '导管', '医用耗材', '医疗器械'],
    wcoTerms: ['syringes', 'needles', 'catheters', 'medical'],
    boostCodes: ['901831', '901832', '901839', '901890', '9018'],
  },
  {
    triggers: [
      'nitrile gloves', 'medical gloves', 'exam gloves', 'latex gloves', 'disposable gloves', 'pvc gloves', 'pe gloves',
      '一次性手套', '丁腈手套', '医用手套', '检查手套', '乳胶手套', 'pvc手套', '防护手套', '手套',
    ],
    wcoTerms: ['gloves', 'mittens', 'vulcanised rubber', 'articles of apparel and clothing accessories'],
    boostCodes: ['401512', '401519', '392620'],
  },
  {
    triggers: ['face mask', 'surgical mask', 'n95', 'protective clothing', '口罩', '医用口罩', '防护服'],
    wcoTerms: ['made up articles', 'garments', 'nonwovens'],
    boostCodes: ['630790', '621010'],
  },
  {
    triggers: ['blood pressure monitor', 'thermometer', 'oximeter', 'wheelchair', '血压计', '体温计', '血氧仪', '轮椅'],
    wcoTerms: ['thermometers', 'electro-diagnostic', 'carriages for disabled'],
    boostCodes: ['901819', '902519', '871310', '871390'],
  },
  {
    triggers: ['cosmetics', 'skincare', 'beauty', 'serum', 'makeup', 'lipstick', 'face mask sheet', 'perfume', '化妆品', '护肤品', '口红', '面膜', '香水', '彩妆'],
    wcoTerms: ['beauty', 'make-up', 'skin care', 'perfumes'],
    boostCodes: ['330499', '330410', '330420', '330300', '3304'],
  },
  {
    triggers: ['wig', 'human hair', 'false eyelashes', '假发', '假睫毛'],
    wcoTerms: ['wigs', 'false beards', 'eyelashes'],
    boostCodes: ['670411', '670420', '670419', '6704'],
  },
];

export function formatHsCode(code: string): string {
  if (code.length === 6) return `${code.slice(0, 4)}.${code.slice(4)}`;
  return code;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 简单英文单复数词干归一化（避免 batteries vs battery / chairs vs chair 失配）
 */
function stemSimple(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('es') && /(ches|shes|xes|zes|ses)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function matchWordBoundary(text: string, term: string): 'exact' | 'prefix' | 'none' {
  const esc = escapeRegExp(term);
  if (new RegExp(`\\b${esc}\\b`, 'i').test(text)) return 'exact';
  // 短词（≤3 字母，如 led/car/oil/bag）严禁前缀/子串模糊匹配，防止 led 匹配 peeled/sanded
  if (term.length <= 3) return 'none';
  if (new RegExp(`\\b${esc}`, 'i').test(text)) return 'prefix';
  return 'none';
}

export function searchHsDataset(
  dataset: HsDataset,
  rawQuery: string,
  options: HsSearchOptions = {},
): HsSearchResult[] {
  const levelFilter = options.levelFilter || 'all';
  const chapterFilter = options.chapterFilter || 'all';
  const limit = options.limit ?? 50;

  const rawQ = String(rawQuery || '').trim().toLowerCase();
  const hasFilter = rawQ.length > 0 || chapterFilter !== 'all' || levelFilter !== 'all';
  if (!hasFilter) return [];

  const digitsOnly = rawQ.replace(/[^0-9]/g, '');
  const isNumericQuery = digitsOnly.length >= 2 && /^[0-9.\s-]+$/.test(rawQ);

  // 1) 命中外贸口语同义词规则：严格正向匹配（仅允许查询词 q 完整包含 trigger，严禁短泛词反向劫持长 trigger）
  const matchesTrigger = (q: string, trigger: string): boolean => {
    const t = trigger.toLowerCase();
    if (q === t) return true;
    const isAscii = /^[a-z0-9\s-]+$/i.test(t);
    if (!isAscii) {
      // 中文：仅允许查询词包含规则触发词，绝不允许 t.includes(q) 反向劫持
      return q.includes(t);
    }
    const esc = escapeRegExp(t);
    return new RegExp(`\\b${esc}\\b`, 'i').test(q);
  };

  const matchedSynonyms = rawQ
    ? TRADE_SYNONYM_RULES.filter((rule) => rule.triggers.some((tr) => matchesTrigger(rawQ, tr)))
    : [];

  const boostedCodeSet = new Set<string>();
  const extraWcoTerms: string[] = [];
  for (const rule of matchedSynonyms) {
    for (const c of rule.boostCodes) boostedCodeSet.add(c);
    for (const wt of rule.wcoTerms) extraWcoTerms.push(wt.toLowerCase());
  }

  const rawTerms = rawQ
    .split(/[\s,;/]+/)
    .map((t) => t.replace(/[^a-z0-9\u4e00-\u9fa5-]/g, ''))
    .filter((t) => t.length >= 2);
  const asciiTerms = rawTerms.filter((t) => /^[a-z0-9-]+$/i.test(t));

  const scored: HsSearchResult[] = [];

  for (const [code, desc, len] of dataset.items) {
    if (levelFilter !== 'all' && String(len) !== levelFilter) continue;
    const ch = code.slice(0, 2);
    if (chapterFilter !== 'all' && ch !== chapterFilter) continue;
    const chTitle = dataset.chapters[ch] || '';

    if (!rawQ) {
      scored.push({
        code,
        formattedCode: formatHsCode(code),
        desc,
        len,
        chapter: ch,
        chapterTitle: chTitle,
        score: len === 6 ? 2 : 1,
        matchedBy: 'chapter',
      });
      continue;
    }

    if (isNumericQuery) {
      let score = 0;
      if (code === digitsOnly) score = 120;
      else if (code.startsWith(digitsOnly)) score = 90 - (len - digitsOnly.length);
      else if (code.includes(digitsOnly)) score = 40;
      if (score > 0) {
        scored.push({
          code,
          formattedCode: formatHsCode(code),
          desc,
          len,
          chapter: ch,
          chapterTitle: chTitle,
          score,
          matchedBy: 'code',
        });
      }
      continue;
    }

    const lowerDesc = desc.toLowerCase();
    const lowerCh = chTitle.toLowerCase();

    let score = 0;
    let matchedBy: HsSearchResult['matchedBy'] = 'exact_term';

    // A) 同义词直连税目强加权
    if (boostedCodeSet.has(code)) {
      score += 110;
      matchedBy = 'synonym';
    } else if (boostedCodeSet.has(code.slice(0, 4))) {
      score += 55;
      matchedBy = 'synonym';
    }

    // B) 同义词映射的 WCO 专业词整词匹配
    for (const wt of extraWcoTerms) {
      if (lowerDesc.includes(wt)) {
        score += 36;
        if (matchedBy !== 'synonym') matchedBy = 'synonym';
      } else if (lowerCh.includes(wt)) {
        score += 10;
      }
    }

    // C) 原始英文词整词边界 + 词干匹配
    if (asciiTerms.length > 0) {
      let matchedTerms = 0;
      let descMatchedTerms = 0;
      let termScore = 0;
      for (const term of asciiTerms) {
        const stem = stemSimple(term);
        const mDesc = matchWordBoundary(lowerDesc, term);
        const mStem = mDesc === 'none' && stem !== term ? matchWordBoundary(lowerDesc, stem) : 'none';
        const mCh = mDesc === 'none' && mStem === 'none' ? matchWordBoundary(lowerCh, term) : 'none';

        if (mDesc === 'exact') {
          matchedTerms += 1;
          descMatchedTerms += 1;
          termScore += 32;
        } else if (mDesc === 'prefix' || mStem === 'exact') {
          matchedTerms += 1;
          descMatchedTerms += 1;
          termScore += 24;
        } else if (mStem === 'prefix') {
          matchedTerms += 1;
          descMatchedTerms += 1;
          termScore += 16;
        } else if (mCh !== 'none') {
          matchedTerms += 1;
          termScore += 6;
        }
      }

      if (matchedTerms === asciiTerms.length) {
        score += termScore + 20;
      } else if (matchedTerms > 0 && score > 0) {
        // 已由同义词命中时，叠加部分匹配分
        score += termScore;
      } else if (
        asciiTerms.length >= 2 &&
        descMatchedTerms > 0 &&
        matchedTerms >= Math.ceil(asciiTerms.length / 2)
      ) {
        // 多词英文查询降权部分召回（防未收录修饰词导致 0 结果）
        score += Math.round(termScore * 0.55);
      }
    }

    if (score > 0) {
      // 优先展示 6 位精准子目
      if (len === 6) score += 8;
      else if (len === 4) score += 4;
      scored.push({
        code,
        formattedCode: formatHsCode(code),
        desc,
        len,
        chapter: ch,
        chapterTitle: chTitle,
        score,
        matchedBy,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
  return scored.slice(0, limit);
}
