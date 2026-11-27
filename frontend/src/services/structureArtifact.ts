export interface StructureMetrics {
  protein_residues_predicted?: number;
  avg_plddt?: number;
  ptm?: number;
  iptm?: number;
  model_runtime_seconds?: number;
  cli_seconds?: number;
  protein_ca_rmsd_angstrom?: number;
}

export interface StructureQualityGate {
  status?: 'pass' | 'blocked' | string;
  structure_review_allowed?: boolean;
  docking_structure_review_allowed?: boolean;
  decision?: string;
  metrics?: Record<string, number | null>;
  thresholds?: Record<string, number>;
  reasons?: string[];
  scientific_limit?: string;
}

export interface StructureArtifactManifest {
  schema_version: 1;
  id: string;
  title: string;
  organism?: string;
  structure: {
    url: string;
    format: 'mmcif' | 'pdb';
    sha256?: string;
  };
  validation?: { url: string };
  confidence?: {
    url: string;
    protein_residue_count?: number;
    token_count?: number;
  };
  metrics?: StructureMetrics;
  quality?: StructureQualityGate;
  provenance?: {
    model?: string;
    model_version?: string;
    seed?: number;
    templates?: boolean;
    generated_at?: string;
    source?: string;
  };
}

export interface LoadedStructureArtifact extends StructureArtifactManifest {
  structureUrl: string;
  validationUrl?: string;
  confidenceUrl?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`结构产物清单缺少 ${field}`);
  return value;
}

export function parseArtifactManifest(value: unknown): StructureArtifactManifest {
  if (!isRecord(value) || value.schema_version !== 1) throw new Error('结构产物清单版本不受支持');
  const structure = value.structure;
  if (!isRecord(structure)) throw new Error('结构产物清单缺少 structure');
  const format = structure.format;
  if (format !== 'mmcif' && format !== 'pdb') throw new Error('结构产物格式必须是 mmcif 或 pdb');
  const validation = value.validation;
  if (validation !== undefined && (!isRecord(validation) || typeof validation.url !== 'string')) {
    throw new Error('结构产物清单的 validation.url 无效');
  }
  const validationUrl = isRecord(validation) && typeof validation.url === 'string' ? validation.url : undefined;
  const confidence = value.confidence;
  if (confidence !== undefined && (!isRecord(confidence) || typeof confidence.url !== 'string')) {
    throw new Error('结构产物清单的 confidence.url 无效');
  }
  const confidenceUrl = isRecord(confidence) && typeof confidence.url === 'string' ? confidence.url : undefined;
  return {
    schema_version: 1,
    id: requiredString(value.id, 'id'),
    title: requiredString(value.title, 'title'),
    organism: typeof value.organism === 'string' ? value.organism : undefined,
    structure: {
      url: requiredString(structure.url, 'structure.url'),
      format,
      sha256: typeof structure.sha256 === 'string' ? structure.sha256 : undefined,
    },
    validation: validationUrl ? { url: validationUrl } : undefined,
    confidence: confidenceUrl ? {
      url: confidenceUrl,
      protein_residue_count: isRecord(confidence) && typeof confidence.protein_residue_count === 'number' ? confidence.protein_residue_count : undefined,
      token_count: isRecord(confidence) && typeof confidence.token_count === 'number' ? confidence.token_count : undefined,
    } : undefined,
    metrics: isRecord(value.metrics) ? value.metrics as StructureMetrics : undefined,
    quality: isRecord(value.quality) ? value.quality as StructureQualityGate : undefined,
    provenance: isRecord(value.provenance) ? value.provenance as StructureArtifactManifest['provenance'] : undefined,
  };
}

export async function loadArtifactManifest(manifestUrl: string): Promise<LoadedStructureArtifact> {
  const response = await fetch(manifestUrl);
  if (!response.ok) throw new Error(`结构产物清单请求失败（${response.status}）`);
  const manifest = parseArtifactManifest(await response.json());
  const base = new URL(manifestUrl, window.location.href);
  return {
    ...manifest,
    structureUrl: new URL(manifest.structure.url, base).toString(),
    validationUrl: manifest.validation ? new URL(manifest.validation.url, base).toString() : undefined,
    confidenceUrl: manifest.confidence ? new URL(manifest.confidence.url, base).toString() : undefined,
  };
}

function tokenizeCifRow(line: string): string[] {
  const tokens: string[] = [];
  const pattern = /'(?:[^']|'')*'|"(?:[^"]|"")*"|\S+/g;
  for (const match of line.matchAll(pattern)) tokens.push(match[0]);
  return tokens;
}

export interface StructureQualityCheck {
  atomCount: number;
  residueCount: number;
  confidenceCount: number;
  chainCount: number;
}

export function validateMmcif(text: string): StructureQualityCheck {
  if (text.length < 100 || !text.includes('_atom_site.')) throw new Error('结构文件缺少 mmCIF 原子坐标表');
  const lines = text.split(/\r?\n/);
  const headers: string[] = [];
  let inAtomLoop = false;
  let readingHeaders = false;
  let atomCount = 0;
  let confidenceCount = 0;
  const residues = new Set<string>();
  const chains = new Set<string>();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      if (inAtomLoop && atomCount > 0) break;
      continue;
    }
    if (line === 'loop_') {
      inAtomLoop = false;
      readingHeaders = false;
      headers.length = 0;
      continue;
    }
    if (line.startsWith('_atom_site.')) {
      inAtomLoop = true;
      readingHeaders = true;
      headers.push(line.split(/\s+/)[0]);
      continue;
    }
    if (!inAtomLoop) continue;
    if (readingHeaders && line.startsWith('_')) {
      headers.push(line.split(/\s+/)[0]);
      continue;
    }
    readingHeaders = false;
    const fields = tokenizeCifRow(line);
    if (fields.length < headers.length) continue;
    const index = (name: string) => headers.indexOf(name);
    const coordinateIndexes = ['_atom_site.Cartn_x', '_atom_site.Cartn_y', '_atom_site.Cartn_z'].map(index);
    if (coordinateIndexes.some(value => value < 0)) throw new Error('结构文件缺少原子坐标字段');
    const xyz = coordinateIndexes.map(value => Number(fields[value]));
    if (xyz.some(value => !Number.isFinite(value))) throw new Error('结构文件包含无效坐标');
    atomCount += 1;
    const confidenceIndex = index('_atom_site.B_iso_or_equiv');
    if (confidenceIndex >= 0 && Number.isFinite(Number(fields[confidenceIndex]))) confidenceCount += 1;
    const asym = fields[index('_atom_site.label_asym_id')] ?? '';
    if (asym && asym !== '?' && asym !== '.') chains.add(asym);
    const seqIndex = index('_atom_site.label_seq_id') >= 0 ? index('_atom_site.label_seq_id') : index('_atom_site.auth_seq_id');
    const seq = seqIndex >= 0 ? fields[seqIndex] : '';
    if (seq && seq !== '?' && seq !== '.') { residues.add(`${asym}:${seq}`);  }
  }
  if (atomCount === 0) throw new Error('结构文件没有可用原子坐标');
  return { atomCount, residueCount: residues.size, confidenceCount, chainCount: chains.size };
}

export function mergeMetrics(manifestMetrics: StructureMetrics | undefined, validationMetrics: unknown): StructureMetrics {
  const fromValidation = isRecord(validationMetrics) ? validationMetrics as StructureMetrics : {};
  return { ...fromValidation, ...manifestMetrics };
}
