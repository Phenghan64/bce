"""Read a user structure without renumbering its chains or design positions."""
import math
import re
import gemmi


def import_structure(data, extension):
    try:
        if extension == ".pdb":
            st = gemmi.read_pdb_string(data)
        else:
            st = gemmi.make_structure_from_block(gemmi.cif.read_string(data).sole_block())
    except (RuntimeError, ValueError) as e:
        raise ValueError("无法解析结构文件") from e
    if len(st) != 1:
        raise ValueError("请选择含一个坐标模型的文件")
    chains, ligands, seen = {}, [], set()
    st.remove_alternative_conformations()
    for chain in st[0]:
        if not re.fullmatch(r"[A-Za-z0-9]", chain.name):
            raise ValueError("当前 MPNN 输入转换需要单字符链名")
        for r in chain:
            if r.is_water():
                continue
            if r.seqid.icode.strip() or not (1 <= r.seqid.num <= 9999):
                raise ValueError("当前执行器需要无插入码的正整数残基编号")
            if not all(math.isfinite(v) for a in r for v in a.pos):
                raise ValueError("存在无效坐标")
            label = f"{chain.name}{r.seqid.num}"
            if label in seen:
                raise ValueError("链内存在重复残基编号")
            seen.add(label)
            info = gemmi.find_tabulated_residue(r.name)
            if info.is_amino_acid():
                if not info.is_standard() or not all(r.find_atom(n, '*') for n in ('N','CA','C','O')):
                    raise ValueError(f"{label} 需要标准氨基酸和完整的 N/CA/C/O 坐标")
                chains.setdefault(chain.name, []).append(label)
            elif len(r):
                ligands.append(dict(chain=chain.name, number=r.seqid.num, name=r.name, atoms=len(r)))
    if not chains:
        raise ValueError("文件没有可设计的蛋白链")
    return st, dict(chains=chains, ligands=ligands, fixed=[])
