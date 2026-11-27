export type StructureIntent = {
  title: string;
  summary: string;
  confidence: 'high' | 'medium' | 'low';
  normalizedQueries: string[];
  ligandHints: string[];
};

type IntentPattern = Omit<StructureIntent, 'confidence'> & { terms: string[]; confidence: StructureIntent['confidence'] };

const PATTERNS: IntentPattern[] = [
  {
    terms: ['胆盐水解酶', '胆盐水解', 'bsh', 'bile salt hydrolase', 'choloylglycine hydrolase'],
    title: '胆盐水解酶结构预测',
    summary: '识别为 BSH/胆盐水解酶目标，优先检索标准英文名称和常见 UniProt 注释名称。',
    confidence: 'high',
    normalizedQueries: ['bile salt hydrolase', 'choloylglycine hydrolase'],
    ligandHints: ['可手动选择胆汁酸或其共轭物；请提供明确 SMILES/CCD 记录。'],
  },
  {
    terms: ['胶原蛋白酶', '胶原酶', 'collagenase'],
    title: '胶原蛋白酶结构预测',
    summary: '识别为 collagenase 目标；检索结果仍需区分催化结构域、前肽和非目标胶原蛋白。',
    confidence: 'high',
    normalizedQueries: ['collagenase'],
    ligandHints: ['胶原底物属于大分子底物，不能把普通小分子 Vina 分数当作酶活结论。'],
  },
  {
    terms: ['β-葡萄糖苷酶', 'β葡萄糖苷酶', 'beta-glucosidase', 'b-glucosidase'],
    title: 'β-葡萄糖苷酶结构预测',
    summary: '识别为 beta-glucosidase 目标；可进一步用物种和长度缩小候选范围。',
    confidence: 'high',
    normalizedQueries: ['beta-glucosidase', 'glucosidase'],
    ligandHints: ['糖苷类配体需要确认异构体、质子化状态和 SMILES 来源。'],
  },
  {
    terms: ['蛋白酶', '肽酶', 'protease', 'peptidase'],
    title: '蛋白酶结构预测',
    summary: '识别为蛋白酶目标；建议用物种、家族或催化类型进一步限定候选。',
    confidence: 'medium',
    normalizedQueries: ['protease', 'peptidase'],
    ligandHints: ['肽或蛋白底物不适合直接按普通小分子 Vina 流程解释。'],
  },
];

const ACCESSION_RE = /\b(?:[A-Z][0-9][A-Z0-9]{3}[0-9]|[A-Z0-9]{10})\b/i;

export function inferStructureIntent(input: string): StructureIntent {
  const normalized = input.trim().toLowerCase();
  if (!normalized) {
    return {
      title: '等待输入科研目标',
      summary: '可以输入蛋白名称、功能描述、物种或 UniProt accession。',
      confidence: 'low',
      normalizedQueries: [],
      ligandHints: [],
    };
  }

  const matched = PATTERNS.find(pattern => pattern.terms.some(term => normalized.includes(term.toLowerCase())));
  if (matched) {
    return {
      title: matched.title,
      summary: matched.summary,
      confidence: matched.confidence,
      normalizedQueries: matched.normalizedQueries,
      ligandHints: matched.ligandHints,
    };
  }

  if (ACCESSION_RE.test(input.trim())) {
    return {
      title: '按 UniProt accession 精确定位',
      summary: '检测到 accession，将优先使用精确记录；选择后再读取序列和注释。',
      confidence: 'high',
      normalizedQueries: [input.trim()],
      ligandHints: [],
    };
  }

  return {
    title: '通用蛋白功能检索',
    summary: '尚未匹配到受控术语，将使用原始关键词检索；建议补充英文名称、物种或家族信息。',
    confidence: 'low',
    normalizedQueries: [input.trim()],
    ligandHints: [],
  };
}

